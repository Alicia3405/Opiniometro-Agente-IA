"""Registro y definición de herramientas reales del dominio Opiniómetro.

Adaptado de la arquitectura limpia de `patrones-agenticos/comun/herramientas.py`,
conectado directamente con `ServicioPrediccion` para exponer el modelo ML real
y los reportes de lotes/sucursales sin recurrir a heurísticas silenciosas.
"""

from __future__ import annotations

import json
import uuid
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Any, Callable, TYPE_CHECKING

if TYPE_CHECKING:
    from api.service import ServicioPrediccion


@dataclass
class Herramienta:
    """Función Python descrita con esquema JSON estricto para Tool Use."""

    nombre: str
    descripcion: str
    funcion: Callable[..., Any]
    parametros: dict[str, dict[str, Any]] = field(default_factory=dict)
    requeridos: list[str] | None = None

    def esquema_json(self) -> dict[str, Any]:
        """Esquema JSON de parámetros compatible con Gemini FunctionDeclaration."""
        req = self.requeridos if self.requeridos is not None else list(self.parametros.keys())
        return {
            "type": "object",
            "properties": self.parametros,
            "required": req,
        }

    def ejecutar(self, entrada: dict[str, Any]) -> str:
        """Ejecuta la función Python con los argumentos recibidos y serializa el resultado."""
        resultado = self.funcion(**entrada)
        if isinstance(resultado, str):
            return resultado
        return json.dumps(resultado, ensure_ascii=False, default=str)


class RegistroHerramientas:
    """Catálogo acotado de herramientas permitidas para el agente."""

    def __init__(self, herramientas: list[Herramienta]) -> None:
        self._por_nombre: dict[str, Herramienta] = {h.nombre: h for h in herramientas}

    def __contains__(self, nombre: str) -> bool:
        return nombre in self._por_nombre

    def nombres(self) -> list[str]:
        return list(self._por_nombre.keys())

    def obtener(self, nombre: str) -> Herramienta | None:
        return self._por_nombre.get(nombre)

    def filtrar(self, nombres_permitidos: list[str]) -> RegistroHerramientas:
        """Crea un sub-registro solo con las herramientas autorizadas para un especialista."""
        seleccion = [self._por_nombre[n] for n in nombres_permitidos if n in self._por_nombre]
        return RegistroHerramientas(seleccion)

    def definiciones(self) -> list[Herramienta]:
        return list(self._por_nombre.values())

    def ejecutar(self, nombre: str, entrada: dict[str, Any]) -> tuple[str, bool]:
        """Ejecuta una herramienta declarada devolviendo (contenido, es_error).

        Cualquier excepción (incluido fallo del modelo ML) se captura y se retorna
        como observación con `es_error=True` para que el agente informe con claridad.
        """
        herramienta = self._por_nombre.get(nombre)
        if herramienta is None:
            disponibles = ", ".join(self._por_nombre)
            return f"La herramienta '{nombre}' no está autorizada. Disponibles: {disponibles}.", True
        try:
            return herramienta.ejecutar(entrada), False
        except TypeError as exc:
            return f"Argumentos inválidos para {nombre}: {exc}", True
        except Exception as exc:
            return f"Error al ejecutar {nombre}: {type(exc).__name__}: {exc}", True


def crear_registro_opiniometro(
    servicio: ServicioPrediccion,
    ruta_acciones: Path,
) -> RegistroHerramientas:
    """Construye el catálogo de herramientas reales conectadas a ServicioPrediccion."""

    def clasificar_resena_ml(texto: str) -> dict[str, Any]:
        """Invoca predecir_real() sobre artifacts/model.joblib (falla explícitamente si no existe)."""
        texto_limpio = (texto or "").strip()
        if len(texto_limpio) < 3:
            raise ValueError("La reseña debe tener al menos 3 caracteres para clasificarse.")
        # predecir_real() exige el modelo entrenado del 1er parcial y prohíbe el respaldo heurístico
        pred = servicio.predecir_real(texto_limpio)
        return {
            "clase": pred.clase,
            "probabilidad": pred.probabilidad,
            "confianza_porcentaje": pred.confianza_porcentaje,
            "modelo_usado": pred.modelo_usado,
            "tiempo_ms": pred.tiempo_ms,
            "palabras_clave": [p.model_dump() for p in (pred.palabras_clave or [])],
            "tokens_reducidos": pred.preprocesamiento.reducidos[:15],
        }

    def listar_lotes_recientes(limite: int = 5) -> dict[str, Any]:
        """Devuelve los últimos lotes CSV/Excel guardados en artifacts/batches/ (máximo 20)."""
        limite_acotado = max(1, min(int(limite), 20))
        lista = servicio.listar_lotes(limite=limite_acotado)
        return {
            "total": lista.total,
            "lotes": [item.model_dump() for item in lista.lotes],
        }

    def consultar_alertas_lote(batch_id: str) -> dict[str, Any]:
        """Obtiene resumen estadístico y diagnóstico de alertas por sucursal para un batch_id."""
        bid = (batch_id or "").strip()
        if not bid:
            raise ValueError("Debe proporcionar un 'batch_id' válido.")
        lote = servicio.obtener_lote(bid)
        alertas = servicio.obtener_alertas_lote(bid)
        if not lote and not alertas:
            raise ValueError(f"No se encontró ningún lote ni reporte de alertas con batch_id '{bid}'.")
        return {
            "batch_id": bid,
            "nombre_archivo": lote.nombre_archivo if lote else None,
            "resumen_lote": lote.resumen.model_dump() if (lote and lote.resumen) else None,
            "alertas": alertas.model_dump() if alertas else None,
        }

    def consultar_metricas_modelo() -> dict[str, Any]:
        """Lee las métricas oficiales del modelo evaluado (accuracy, F1 macro, matriz de confusión)."""
        metricas = servicio.obtener_metricas()
        return metricas.model_dump()

    def registrar_accion_operativa(
        sucursal: str,
        tipo_accion: str,
        prioridad: str,
        resumen_diagnostico: str,
        borrador_respuesta_cliente: str,
    ) -> dict[str, Any]:
        """Persiste en disco una incidencia/respuesta formal (protegida por pausa HITL)."""
        sucursal_str = (sucursal or "General").strip()
        if not resumen_diagnostico or not resumen_diagnostico.strip():
            raise ValueError("El campo 'resumen_diagnostico' no puede estar vacío.")
        if not borrador_respuesta_cliente or not borrador_respuesta_cliente.strip():
            raise ValueError("El campo 'borrador_respuesta_cliente' no puede estar vacío.")

        # Genera un identificador legible único (ej. ACT-8DA33170) y lo anexa al JSONL de acciones
        accion_id = f"ACT-{str(uuid.uuid4())[:8].upper()}"
        registro = {
            "accion_id": accion_id,
            "timestamp": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            "sucursal": sucursal_str,
            "tipo_accion": tipo_accion,
            "prioridad": prioridad,
            "resumen_diagnostico": resumen_diagnostico.strip(),
            "borrador_respuesta_cliente": borrador_respuesta_cliente.strip(),
        }
        ruta_acciones.parent.mkdir(parents=True, exist_ok=True)
        with open(ruta_acciones, "a", encoding="utf-8") as f:
            f.write(json.dumps(registro, ensure_ascii=False) + "\n")
        return {
            "estado": "REGISTRADA",
            "accion_id": accion_id,
            "archivo_destino": str(ruta_acciones),
            **registro,
        }

    return RegistroHerramientas([
        Herramienta(
            nombre="clasificar_resena_ml",
            descripcion=(
                "Clasifica una reseña de restaurante en español usando el modelo real de Machine Learning "
                "(Regresión Logística + TF-IDF del primer parcial). Devuelve sentimiento ('positivo' o 'negativo'), "
                "probabilidad, confianza y palabras clave con su peso real. Úsala SIEMPRE que el usuario entregue "
                "una reseña para analizar; nunca inventes la clasificación ni los pesos."
            ),
            funcion=clasificar_resena_ml,
            parametros={
                "texto": {
                    "type": "string",
                    "description": "Texto literal de la reseña gastronómica en español.",
                }
            },
            requeridos=["texto"],
        ),
        Herramienta(
            nombre="listar_lotes_recientes",
            descripcion=(
                "Lista los lotes CSV/Excel procesados previamente en Opiniómetro con su batch_id, nombre de archivo, "
                "cantidad de reseñas y si cuentan con alertas por sucursal. Úsala cuando el usuario consulte por lotes "
                "disponibles o no recuerde el batch_id."
            ),
            funcion=listar_lotes_recientes,
            parametros={
                "limite": {
                    "type": "integer",
                    "description": "Cantidad máxima de lotes recientes a devolver (entre 1 y 20).",
                }
            },
            requeridos=[],
        ),
        Herramienta(
            nombre="consultar_alertas_lote",
            descripcion=(
                "Obtiene el resumen estadístico y el diagnóstico de alertas por sucursal (NORMAL, ATENCION, CRITICO) "
                "y palabras críticas de un lote específico mediante su batch_id."
            ),
            funcion=consultar_alertas_lote,
            parametros={
                "batch_id": {
                    "type": "string",
                    "description": "Identificador único del lote (ej. '0349d0ad').",
                }
            },
            requeridos=["batch_id"],
        ),
        Herramienta(
            nombre="consultar_metricas_modelo",
            descripcion=(
                "Consulta las métricas oficiales de evaluación (accuracy, F1 macro, precisión, recall y matriz de "
                "confusión) de los modelos entrenados en Opiniómetro (Regresión Logística, Naive Bayes y Línea Base)."
            ),
            funcion=consultar_metricas_modelo,
            parametros={},
            requeridos=[],
        ),
        Herramienta(
            nombre="registrar_accion_operativa",
            descripcion=(
                "Registra una acción operativa oficial (alerta a cocina, alerta de servicio o propuesta de compensación) "
                "junto con un borrador de respuesta formal al comensal. Úsala cuando detectes una reseña NEGATIVA o una "
                "sucursal en estado CRITICO/ATENCION que requiera seguimiento formal. Esta acción pasa por aprobación humana."
            ),
            funcion=registrar_accion_operativa,
            parametros={
                "sucursal": {
                    "type": "string",
                    "description": "Nombre de la sucursal o 'General' si no se especificó.",
                },
                "tipo_accion": {
                    "type": "string",
                    "enum": ["alerta_cocina", "alerta_servicio", "compensacion_cliente", "seguimiento_mixto"],
                    "description": "Categoría operativa de la acción propuesta.",
                },
                "prioridad": {
                    "type": "string",
                    "enum": ["alta", "media", "baja"],
                    "description": "Nivel de prioridad operativa.",
                },
                "resumen_diagnostico": {
                    "type": "string",
                    "description": "Resumen breve del problema detectado según el clasificador ML y palabras clave.",
                },
                "borrador_respuesta_cliente": {
                    "type": "string",
                    "description": "Respuesta empática y profesional sugerida para el comensal.",
                },
            },
            requeridos=[
                "sucursal",
                "tipo_accion",
                "prioridad",
                "resumen_diagnostico",
                "borrador_respuesta_cliente",
            ],
        ),
    ])
