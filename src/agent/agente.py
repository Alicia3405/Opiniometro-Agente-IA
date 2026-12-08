"""Orquestador principal del agente: Copiloto Operativo de Reseñas y Sucursales.

Combina tres patrones agénticos en un mismo caso de uso:
1. Router y especialistas (Patrón 7): enruta cada solicitud y selecciona prompt + herramientas.
2. Tool use (Patrón 1): ejecuta herramientas reales del servicio de predicción y lotes.
3. Human in the loop (Patrón 9): pausa acciones operativas de riesgo con checkpoint en disco.
"""

from __future__ import annotations

import json
import re
import time
from dataclasses import dataclass, field
from typing import Any, Literal, Optional, TYPE_CHECKING

from api.service import ServicioPrediccionNoDisponibleError
from src.agent.cliente_llm import (
    ClienteGemini,
    ErrorConfiguracionLLM,
    LlamadaHerramienta,
)
from src.agent.config import ConfigAgente
from src.agent.enrutador import Enrutador, Ruta
from src.agent.herramientas import RegistroHerramientas, crear_registro_opiniometro
from src.agent.politica_aprobacion import (
    AuditoriaHITL,
    NivelRiesgo,
    PoliticaAprobacion,
    PuntoDeControl,
)
from src.agent.traza import TrazaEjecucion

if TYPE_CHECKING:
    from api.service import ServicioPrediccion

EstadoAgente = Literal[
    "COMPLETED",
    "NEEDS_INFO",
    "WAITING_APPROVAL",
    "OUT_OF_SCOPE",
    "ERROR",
]

SISTEMA_ESPECIALISTA_RESENA = """Eres el Especialista en Auditoría de Reseñas del sistema Opiniómetro de Restaurantes.
Responde siempre en español, de forma clara, verificable y profesional.

Reglas obligatorias:
1. SIEMPRE llama primero a `clasificar_resena_ml` pasando el texto de la reseña. Nunca inventes la polaridad, la probabilidad ni las palabras clave.
2. Si `clasificar_resena_ml` devuelve un error (`error` / fallo del modelo), NO clasifiques ni adivines el sentimiento por tu cuenta: informa claramente al usuario que el servicio de predicción falló y explica el motivo recibido.
3. Si el sentimiento real es 'positivo': entrega un diagnóstico breve citando la certeza y palabras clave reales, junto con un mensaje corto de agradecimiento al cliente. NO llames a `registrar_accion_operativa`.
4. Si el sentimiento real es 'negativo': llama a `registrar_accion_operativa` con los detalles de la queja detectada (sucursal si se mencionó o 'General', tipo_accion adecuada, prioridad, resumen_diagnostico basado en las palabras clave reales y borrador_respuesta_cliente empático).
5. Si en el texto el usuario en realidad NO entregó ninguna reseña válida para analizar, pide el texto de la reseña sin inventar datos.
6. Cuando recibas el resultado de `registrar_accion_operativa` (aprobado, editado o rechazado por una persona), redacta el cierre informando exactamente qué decidió el revisor."""

SISTEMA_ESPECIALISTA_LOTES = """Eres el Especialista en Monitoreo de Sucursales y Métricas de Opiniómetro de Restaurantes.
Responde siempre en español usando únicamente datos reales devueltos por las herramientas.

Reglas obligatorias:
1. Si el usuario menciona un `batch_id`, llama a `consultar_alertas_lote`.
2. Si el usuario pregunta por lotes, alertas o sucursales pero NO dio un `batch_id`, llama primero a `listar_lotes_recientes`. Si hay lotes disponibles, puedes consultar las alertas del lote más reciente o mostrarle los lotes encontrados para que elija.
3. Si el usuario pregunta por precisión, F1, matriz de confusión o comparación de modelos, llama a `consultar_metricas_modelo`.
4. Si una herramienta devuelve un error o indica que un lote no existe, explícalo con claridad y muestra los lotes disponibles si ayuda.
5. No inventes cifras, porcentajes ni nombres de sucursales."""


@dataclass
class PropuestaPendiente:
    """Acción propuesta por el agente que espera decisión humana."""

    checkpoint_id: str
    herramienta: str
    argumentos: dict[str, Any]
    motivo_pausa: str


@dataclass
class ResultadoAgente:
    """Respuesta unificada de cualquier ejecución (inicial o reanudada) del agente."""

    estado: EstadoAgente
    respuesta: str
    ruta: str | None = None
    confianza_router: float | None = None
    motivo_router: str | None = None
    clasificacion_ml: dict[str, Any] | None = None
    propuesta_pendiente: PropuestaPendiente | None = None
    accion_registrada: dict[str, Any] | None = None
    lote_adjunto: dict[str, Any] | None = None
    traza: dict[str, Any] = field(default_factory=dict)


class CopilotoRestaurantes:
    """Agente principal integrado con ServicioPrediccion."""

    def __init__(
        self,
        servicio: ServicioPrediccion,
        config: ConfigAgente,
        cliente: Any | None = None,
    ) -> None:
        self.servicio = servicio
        self.config = config
        # Permite inyectar ClienteGuion en pruebas; en producción usa ClienteGemini real
        self.cliente = cliente or ClienteGemini(config)
        # Registra las 5 herramientas reales conectadas a ServicioPrediccion
        self.registro_completo: RegistroHerramientas = crear_registro_opiniometro(
            servicio, config.ruta_acciones
        )
        # Patrón 7: enrutador con umbral de confianza mínimo (por defecto 0.60)
        self.enrutador = Enrutador(self.cliente, umbral=config.umbral_router)
        # Patrón 9: política de aprobación, checkpoints en disco y bitácora de auditoría
        self.politica = PoliticaAprobacion()
        self.checkpoints = PuntoDeControl(config.dir_checkpoints)
        self.auditoria = AuditoriaHITL(config.ruta_auditoria)

    def _validar_entrada(self, mensaje: str) -> str | None:
        """Valida longitud (3..4000) y presencia de letras antes de gastar tokens LLM."""
        limpio = (mensaje or "").strip()
        if not limpio:
            return "La consulta no puede estar vacía. Escribe una reseña o una pregunta sobre lotes/sucursales."
        if len(limpio) < 3:
            return "La solicitud es demasiado corta. Por favor escribe al menos una frase o reseña."
        if len(limpio) > self.config.max_caracteres_entrada:
            return (
                f"La solicitud supera el límite permitido de {self.config.max_caracteres_entrada} caracteres."
            )
        # Evita enviar solo símbolos o números ("12345 ???") al enrutador
        if not re.search(r"[a-zA-ZáéíóúüñÁÉÍÓÚÜÑ]", limpio):
            return "La solicitud debe contener texto alfabético comprensible."
        return None

    def _cerrar_traza(
        self,
        traza: TrazaEjecucion,
        estado: EstadoAgente,
        inicio: float,
    ) -> dict[str, Any]:
        """Calcula latencia total, tokens consumidos y persiste la traza en JSON."""
        traza.estado_final = estado
        traza.tiempo_ms = round((time.perf_counter() - inicio) * 1000, 2)
        traza.uso_tokens = self.cliente.uso.a_dict() if hasattr(self.cliente, "uso") else {}
        traza.guardar(self.config.dir_trazas)
        return traza.a_dict()

    def consultar(
        self,
        mensaje: str,
        historial: list[dict[str, str]] | None = None,
    ) -> ResultadoAgente:
        """Procesa una nueva solicitud de usuario aplicando Router + Tool Use + HITL."""
        inicio = time.perf_counter()
        traza = TrazaEjecucion(mensaje)

        # 1. Validación estricta de límites de entrada
        error_validacion = self._validar_entrada(mensaje)
        if error_validacion:
            traza.agregar("validacion", "Entrada rechazada por límites", motivo=error_validacion)
            traza.agregar("error", error_validacion)
            return ResultadoAgente(
                estado="NEEDS_INFO",
                respuesta=error_validacion,
                traza=self._cerrar_traza(traza, "NEEDS_INFO", inicio),
            )
        traza.agregar("validacion", "Entrada validada correctamente", longitud=len(mensaje.strip()))
        return self._procesar_con_router(
            mensaje=mensaje.strip(),
            historial=historial,
            traza=traza,
            inicio=inicio,
            lote_adjunto=None,
        )

    def consultar_archivo(
        self,
        contenido_bytes: bytes,
        nombre_archivo: str,
        mensaje_usuario: str | None = None,
    ) -> ResultadoAgente:
        """Procesa un archivo CSV/Excel recién subido con el modelo ML real y analiza solo ese lote."""
        inicio = time.perf_counter()
        pregunta = (mensaje_usuario or "").strip() or (
            "Analiza únicamente este archivo recién subido y resume sus alertas operativas por sucursal."
        )
        traza = TrazaEjecucion(f"[Archivo: {nombre_archivo}] {pregunta}")

        error_validacion = self._validar_entrada(pregunta)
        if error_validacion:
            traza.agregar("validacion", "Entrada rechazada por límites", motivo=error_validacion)
            traza.agregar("error", error_validacion)
            return ResultadoAgente(
                estado="NEEDS_INFO",
                respuesta=error_validacion,
                traza=self._cerrar_traza(traza, "NEEDS_INFO", inicio),
            )
        traza.agregar(
            "validacion",
            "Archivo y consulta validados",
            nombre_archivo=nombre_archivo,
            longitud_consulta=len(pregunta),
        )

        # 1. Procesar el archivo con el servicio ML real del 1er parcial (sin respaldo heurístico)
        try:
            lote_resp, _, alertas_resp = self.servicio.procesar_archivo_tabular(
                contenido_bytes,
                nombre_archivo,
                permitir_respaldo=False,
            )
        except ServicioPrediccionNoDisponibleError as exc:
            msg_error = (
                f"No se pudo procesar el archivo '{nombre_archivo}' porque el modelo real de "
                f"predicción no está disponible: {exc}"
            )
            traza.agregar("error", "Fallo del servicio de predicción al procesar archivo", error=str(exc))
            return ResultadoAgente(
                estado="ERROR",
                respuesta=msg_error,
                traza=self._cerrar_traza(traza, "ERROR", inicio),
            )

        lote_info = {
            "batch_id": lote_resp.batch_id,
            "nombre_archivo": lote_resp.nombre_archivo,
            "total_filas": lote_resp.total_filas,
            "resumen": lote_resp.resumen.model_dump() if lote_resp.resumen else None,
            "sucursales_en_alerta": alertas_resp.sucursales_en_alerta if alertas_resp else 0,
            "archivo_descargable": lote_resp.archivo_descargable,
        }
        traza.agregar(
            "archivo_lote",
            f"Archivo procesado con ML real (batch_id={lote_resp.batch_id}, {lote_resp.total_filas} filas)",
            batch_id=lote_resp.batch_id,
            nombre_archivo=lote_resp.nombre_archivo,
            total_filas=lote_resp.total_filas,
        )

        mensaje_acotado = (
            f"El usuario acaba de subir el archivo '{lote_resp.nombre_archivo}', procesado como "
            f"batch_id='{lote_resp.batch_id}' ({lote_resp.total_filas} filas). "
            f"Usa la herramienta `consultar_alertas_lote` EXCLUSIVAMENTE con batch_id='{lote_resp.batch_id}' "
            f"(no consultes lotes anteriores ni de otros archivos) y responde a su solicitud: {pregunta}"
        )
        return self._procesar_con_router(
            mensaje=mensaje_acotado,
            historial=None,
            traza=traza,
            inicio=inicio,
            lote_adjunto=lote_info,
        )

    def _procesar_con_router(
        self,
        *,
        mensaje: str,
        historial: list[dict[str, str]] | None,
        traza: TrazaEjecucion,
        inicio: float,
        lote_adjunto: dict[str, Any] | None,
    ) -> ResultadoAgente:
        # Construir contexto breve si el usuario está respondiendo a una aclaración previa
        texto_para_enrutar = mensaje
        if historial:
            ultimos = historial[-4:]
            resumen_previo = "\n".join(
                f"{item.get('rol', 'user')}: {item.get('texto', '')}" for item in ultimos if item.get("texto")
            )
            if resumen_previo:
                texto_para_enrutar = f"Contexto previo:\n{resumen_previo}\n\nMensaje actual:\n{mensaje}"

        # 2. Patrón 7: Router
        try:
            ruta: Ruta = self.enrutador.clasificar(texto_para_enrutar)
        except ErrorConfiguracionLLM as exc:
            traza.agregar("error", "Falta configuración de API key LLM", error=str(exc))
            return ResultadoAgente(
                estado="ERROR",
                respuesta=str(exc),
                lote_adjunto=lote_adjunto,
                traza=self._cerrar_traza(traza, "ERROR", inicio),
            )
        except Exception as exc:
            traza.agregar("error", "Error en el enrutador LLM", error=str(exc))
            return ResultadoAgente(
                estado="ERROR",
                respuesta=f"No se pudo enrutar la solicitud por un error del modelo de lenguaje: {exc}",
                lote_adjunto=lote_adjunto,
                traza=self._cerrar_traza(traza, "ERROR", inicio),
            )

        ruta_efectiva = ruta.especialista
        confiable = self.enrutador.es_confiable(ruta)
        if not confiable and ruta_efectiva != "fuera_de_alcance":
            ruta_efectiva = "aclaracion"

        traza.ruta_seleccionada = ruta_efectiva
        traza.confianza_router = round(ruta.confianza, 3)
        traza.motivo_router = ruta.motivo
        traza.agregar(
            "router",
            f"Ruta seleccionada: {ruta_efectiva}",
            especialista_original=ruta.especialista,
            confianza=round(ruta.confianza, 3),
            confiable=confiable,
            motivo=ruta.motivo,
            dato_faltante=ruta.dato_faltante,
        )

        # 3. Rutas sin herramientas: fuera de alcance o solicitud incompleta
        if ruta_efectiva == "fuera_de_alcance":
            respuesta_fuera = (
                "Lo siento, esa solicitud está fuera de mi alcance. Soy el Copiloto de **Opiniómetro de Restaurantes**: "
                "puedo clasificar reseñas de clientes en español con nuestro modelo de Machine Learning, detectar quejas "
                "y palabras clave, consultar alertas operativas por sucursal en lotes procesados o mostrar métricas del modelo."
            )
            traza.agregar("respuesta", "Solicitud rechazada por estar fuera del dominio")
            return ResultadoAgente(
                estado="OUT_OF_SCOPE",
                respuesta=respuesta_fuera,
                ruta=ruta_efectiva,
                confianza_router=traza.confianza_router,
                motivo_router=ruta.motivo,
                lote_adjunto=lote_adjunto,
                traza=self._cerrar_traza(traza, "OUT_OF_SCOPE", inicio),
            )

        if ruta_efectiva == "aclaracion":
            detalle_falta = ruta.dato_faltante or "el texto completo de la reseña o el batch_id del lote"
            respuesta_aclarar = (
                f"Para ayudarte necesito un poco más de información: por favor indícame **{detalle_falta}**. "
                "Por ejemplo, pega la reseña del comensal o indica el identificador del lote que deseas revisar."
            )
            traza.agregar("respuesta", "Solicitud incompleta: se pidió aclaración al usuario")
            return ResultadoAgente(
                estado="NEEDS_INFO",
                respuesta=respuesta_aclarar,
                ruta=ruta_efectiva,
                confianza_router=traza.confianza_router,
                motivo_router=ruta.motivo,
                lote_adjunto=lote_adjunto,
                traza=self._cerrar_traza(traza, "NEEDS_INFO", inicio),
            )

        # 4. Seleccionar especialista y subconjunto acotado de herramientas (principio de mínimo privilegio)
        if ruta_efectiva == "auditoria_resena":
            sistema = SISTEMA_ESPECIALISTA_RESENA
            subregistro = self.registro_completo.filtrar(
                ["clasificar_resena_ml", "registrar_accion_operativa"]
            )
        else:
            sistema = SISTEMA_ESPECIALISTA_LOTES
            # Si viene un archivo adjunto recién subido, se bloquea el acceso a lotes viejos:
            # el especialista solo puede consultar el batch_id recién generado.
            herrs_lotes = (
                ["consultar_alertas_lote"]
                if lote_adjunto is not None
                else ["listar_lotes_recientes", "consultar_alertas_lote", "consultar_metricas_modelo"]
            )
            subregistro = self.registro_completo.filtrar(herrs_lotes)

        mensajes: list[dict[str, Any]] = []
        if historial:
            for item in historial[-4:]:
                texto_h = (item.get("texto") or "").strip()
                if texto_h:
                    rol_h = "model" if item.get("rol") == "assistant" else "user"
                    mensajes.append({"role": rol_h, "text": texto_h})
        mensajes.append({"role": "user", "content": mensaje})
        return self._ejecutar_bucle(
            mensajes=mensajes,
            sistema=sistema,
            subregistro=subregistro,
            traza=traza,
            ruta_efectiva=ruta_efectiva,
            inicio=inicio,
            clasificacion_ml=None,
            accion_registrada=None,
            lote_adjunto=lote_adjunto,
        )

    def _ejecutar_bucle(
        self,
        *,
        mensajes: list[dict[str, Any]],
        sistema: str,
        subregistro: RegistroHerramientas,
        traza: TrazaEjecucion,
        ruta_efectiva: str,
        inicio: float,
        clasificacion_ml: dict[str, Any] | None,
        accion_registrada: dict[str, Any] | None,
        lote_adjunto: dict[str, Any] | None = None,
        vuelta_inicial: int = 1,
    ) -> ResultadoAgente:
        """Bucle acotado de Tool Use + control HITL."""
        fallo_predictor = False
        herramientas_def = subregistro.definiciones()

        # Tope duro de vueltas (max_vueltas=5) para garantizar terminación en 2-3s/consulta
        for vuelta in range(vuelta_inicial, self.config.max_vueltas + 1):
            try:
                resp = self.cliente.completar(
                    mensajes,
                    sistema=sistema,
                    herramientas=herramientas_def,
                    modelo=self.config.modelo,
                )
            except ErrorConfiguracionLLM as exc:
                traza.agregar("error", "Falta configuración de API key LLM", error=str(exc))
                return ResultadoAgente(
                    estado="ERROR",
                    respuesta=str(exc),
                    ruta=ruta_efectiva,
                    confianza_router=traza.confianza_router,
                    motivo_router=traza.motivo_router,
                    clasificacion_ml=clasificacion_ml,
                    lote_adjunto=lote_adjunto,
                    traza=self._cerrar_traza(traza, "ERROR", inicio),
                )
            except Exception as exc:
                traza.agregar("error", "Fallo al invocar el modelo LLM", error=str(exc))
                return ResultadoAgente(
                    estado="ERROR",
                    respuesta=f"Ocurrió un error al comunicarse con el modelo de lenguaje: {exc}",
                    ruta=ruta_efectiva,
                    confianza_router=traza.confianza_router,
                    motivo_router=traza.motivo_router,
                    clasificacion_ml=clasificacion_ml,
                    lote_adjunto=lote_adjunto,
                    traza=self._cerrar_traza(traza, "ERROR", inicio),
                )

            if resp.pensamiento:
                traza.agregar("pensamiento", f"Razonamiento (vuelta {vuelta})", resumen=resp.pensamiento[:400])

            # Guardar turno del modelo en el historial serializable
            mensajes.append({
                "role": "model",
                "text": resp.texto,
                "llamadas": [ll.a_dict() for ll in resp.llamadas],
                "raw_content_dict": resp.raw_content_dict,
            })

            # Si no pidió herramientas, el especialista entregó su respuesta final
            if not resp.llamadas:
                estado_final: EstadoAgente = "ERROR" if fallo_predictor else "COMPLETED"
                traza.agregar("respuesta", f"Respuesta final del especialista ({estado_final})")
                return ResultadoAgente(
                    estado=estado_final,
                    respuesta=resp.texto or "Proceso completado.",
                    ruta=ruta_efectiva,
                    confianza_router=traza.confianza_router,
                    motivo_router=traza.motivo_router,
                    clasificacion_ml=clasificacion_ml,
                    accion_registrada=accion_registrada,
                    lote_adjunto=lote_adjunto,
                    traza=self._cerrar_traza(traza, estado_final, inicio),
                )

            # Ejecutar llamadas del turno respetando la política de aprobación
            resultados_turno: list[dict[str, Any]] = []
            for idx, llamada in enumerate(resp.llamadas):
                nivel = self.politica.evaluar(llamada.nombre, llamada.argumentos)
                traza.agregar(
                    "tool_call",
                    f"Llamada a {llamada.nombre} (riesgo: {nivel.value})",
                    herramienta=llamada.nombre,
                    argumentos=llamada.argumentos,
                    nivel_riesgo=nivel.value,
                )

                if nivel is NivelRiesgo.APROBAR:
                    # Patrón 9 (HITL): se detiene ANTES de ejecutar la acción crítica y guarda
                    # el estado en disco para reanudarlo solo tras decisión humana explícita.
                    motivo_pausa = (
                        "La acción `registrar_accion_operativa` registra un ticket operativo formal y "
                        "prepara una respuesta al comensal; por política de seguridad requiere aprobación humana."
                    )
                    pendientes = [ll.a_dict() for ll in resp.llamadas[idx:]]
                    traza.agregar(
                        "hitl_pause",
                        f"Pausa Human-in-the-Loop para aprobar {llamada.nombre}",
                        herramienta=llamada.nombre,
                        argumentos=llamada.argumentos,
                    )
                    checkpoint_id = self.checkpoints.guardar({
                        "ruta": ruta_efectiva,
                        "sistema": sistema,
                        "herramientas_permitidas": subregistro.nombres(),
                        "vuelta": vuelta,
                        "mensajes": mensajes,
                        "resultados_parciales": resultados_turno,
                        "llamadas_pendientes": pendientes,
                        "clasificacion_ml": clasificacion_ml,
                        "traza": traza.a_dict(),
                    })
                    propuesta = PropuestaPendiente(
                        checkpoint_id=checkpoint_id,
                        herramienta=llamada.nombre,
                        argumentos=llamada.argumentos,
                        motivo_pausa=motivo_pausa,
                    )
                    respuesta_pausa = (
                        "He analizado la reseña con el modelo de Opiniómetro y detecté una **queja negativa** "
                        "que amerita seguimiento. Propongo registrar una acción operativa y borrador de respuesta, "
                        "pero quedo en **pausa esperando tu aprobación** (puedes aprobar, editar o rechazar)."
                    )
                    return ResultadoAgente(
                        estado="WAITING_APPROVAL",
                        respuesta=respuesta_pausa,
                        ruta=ruta_efectiva,
                        confianza_router=traza.confianza_router,
                        motivo_router=traza.motivo_router,
                        clasificacion_ml=clasificacion_ml,
                        propuesta_pendiente=propuesta,
                        traza=self._cerrar_traza(traza, "WAITING_APPROVAL", inicio),
                    )

                # Nivel AUTOMATICO: ejecutar herramienta
                contenido, es_error = subregistro.ejecutar(llamada.nombre, llamada.argumentos)
                traza.registrar_herramienta(
                    nombre=llamada.nombre,
                    argumentos=llamada.argumentos,
                    resultado=contenido,
                    es_error=es_error,
                    nivel_riesgo=nivel.value,
                )
                traza.agregar(
                    "error" if es_error else "tool_result",
                    f"Resultado de {llamada.nombre}" + (" (ERROR)" if es_error else ""),
                    herramienta=llamada.nombre,
                    es_error=es_error,
                    error=contenido if es_error else None,
                )

                if llamada.nombre == "clasificar_resena_ml":
                    if es_error:
                        fallo_predictor = True
                    else:
                        try:
                            clasificacion_ml = json.loads(contenido)
                        except Exception:
                            pass

                resultados_turno.append({
                    "id": llamada.id,
                    "nombre": llamada.nombre,
                    "content": contenido,
                    "is_error": es_error,
                })

            mensajes.append({"role": "user", "tool_results": resultados_turno})

        # Tope de vueltas alcanzado
        traza.agregar("error", f"Se alcanzó el tope de {self.config.max_vueltas} vueltas")
        return ResultadoAgente(
            estado="ERROR",
            respuesta=(
                f"Se alcanzó el límite máximo de {self.config.max_vueltas} iteraciones de herramientas "
                "sin completar la respuesta final."
            ),
            ruta=ruta_efectiva,
            confianza_router=traza.confianza_router,
            motivo_router=traza.motivo_router,
            clasificacion_ml=clasificacion_ml,
            traza=self._cerrar_traza(traza, "ERROR", inicio),
        )

    def reanudar(
        self,
        *,
        checkpoint_id: str,
        decision: Literal["aprobar", "editar", "rechazar"],
        cambios: Optional[dict[str, Any]] = None,
        motivo: Optional[str] = None,
        revisor: str = "Gerente",
    ) -> ResultadoAgente:
        """Reanuda un agente pausado por Human in the loop tras la decisión humana."""
        inicio = time.perf_counter()
        estado_guardado = self.checkpoints.cargar(checkpoint_id)
        if estado_guardado is None:
            raise KeyError(f"No existe ningún punto de control pendiente con id '{checkpoint_id}'.")

        traza = TrazaEjecucion.desde_dict(estado_guardado["traza"])
        ruta_efectiva: str = estado_guardado["ruta"]
        sistema: str = estado_guardado["sistema"]
        subregistro = self.registro_completo.filtrar(estado_guardado["herramientas_permitidas"])
        mensajes: list[dict[str, Any]] = list(estado_guardado["mensajes"])
        resultados_turno: list[dict[str, Any]] = list(estado_guardado.get("resultados_parciales", []))
        pendientes: list[dict[str, Any]] = list(estado_guardado["llamadas_pendientes"])
        clasificacion_ml = estado_guardado.get("clasificacion_ml")
        vuelta_pausa = int(estado_guardado.get("vuelta", 1))

        primera = pendientes[0]
        nombre_herr = primera["nombre"]
        args_finales = dict(primera.get("argumentos", {}))
        accion_registrada = None

        # Si el usuario optó por "editar" en la web, solo se sobrescriben campos permitidos
        if decision == "editar" and cambios:
            campos_editables = {
                "sucursal",
                "tipo_accion",
                "prioridad",
                "resumen_diagnostico",
                "borrador_respuesta_cliente",
            }
            for k, v in cambios.items():
                if k in campos_editables and v is not None and str(v).strip():
                    args_finales[k] = str(v).strip()

        self.auditoria.registrar(
            checkpoint_id=checkpoint_id,
            herramienta=nombre_herr,
            decision=decision,
            revisor=revisor,
            motivo=motivo,
            argumentos_finales=args_finales if decision != "rechazar" else None,
        )
        traza.agregar(
            "hitl_decision",
            f"Decisión humana: {decision.upper()} por {revisor}",
            decision=decision,
            revisor=revisor,
            motivo=motivo,
            cambios=cambios,
        )

        if decision in ("aprobar", "editar"):
            contenido, es_error = subregistro.ejecutar(nombre_herr, args_finales)
            traza.registrar_herramienta(
                nombre=nombre_herr,
                argumentos=args_finales,
                resultado=contenido,
                es_error=es_error,
                nivel_riesgo=NivelRiesgo.APROBAR.value,
            )
            traza.agregar(
                "error" if es_error else "tool_result",
                f"Ejecución tras aprobación de {nombre_herr}",
                herramienta=nombre_herr,
                es_error=es_error,
            )
            if not es_error:
                try:
                    accion_registrada = json.loads(contenido)
                except Exception:
                    pass
            if decision == "editar":
                contenido = (
                    f"[La persona revisora ({revisor}) EDITÓ los parámetros antes de aprobar]\n"
                    f"{contenido}"
                )
            resultados_turno.append({
                "id": primera["id"],
                "nombre": nombre_herr,
                "content": contenido,
                "is_error": es_error,
            })
        else:
            razon = (motivo or "El revisor decidió no registrar la acción operativa.").strip()
            msg_rechazo = (
                f"Acción '{nombre_herr}' RECHAZADA por {revisor}. Motivo: {razon}. "
                "No se guardó ninguna acción ni se enviará respuesta. Informa esto al usuario."
            )
            traza.registrar_herramienta(
                nombre=nombre_herr,
                argumentos=args_finales,
                resultado=msg_rechazo,
                es_error=False,
                nivel_riesgo=NivelRiesgo.APROBAR.value,
            )
            resultados_turno.append({
                "id": primera["id"],
                "nombre": nombre_herr,
                "content": msg_rechazo,
                "is_error": False,
            })

        # Cerrar checkpoint una vez procesada la decisión
        self.checkpoints.borrar(checkpoint_id)

        mensajes.append({"role": "user", "tool_results": resultados_turno})

        return self._ejecutar_bucle(
            mensajes=mensajes,
            sistema=sistema,
            subregistro=subregistro,
            traza=traza,
            ruta_efectiva=ruta_efectiva,
            inicio=inicio,
            clasificacion_ml=clasificacion_ml,
            accion_registrada=accion_registrada,
            vuelta_inicial=vuelta_pausa + 1,
        )
