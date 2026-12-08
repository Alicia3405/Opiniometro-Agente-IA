"""Suite de pruebas automatizadas del Copiloto Operativo (Agente de IA).

Usa `ClienteGuion` (doble de prueba sin red ni API key) para verificar de forma
determinista y reproducible los 5 escenarios obligatorios de la Sección 5 del enunciado,
más los flujos de aprobación/edición/rechazo de Human in the loop y los endpoints FastAPI.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from api.main import app
from api.service import ServicioPrediccion
from src.agent.agente import CopilotoRestaurantes
from src.agent.cliente_llm import ClienteGuion, guion_herramienta, guion_texto
from src.agent.config import cargar_config_agente
from src.agent.enrutador import Ruta


def _config_temporal(tmp_path: Path):
    return cargar_config_agente(dir_artefactos=tmp_path)


def test_escenario_1a_resena_positiva_usa_modelo_real_sin_pausa(tmp_path: Path):
    """Escenario 1 (Positiva): usa el modelo ML del 1er parcial y responde sin pausa HITL."""
    servicio = ServicioPrediccion()
    if not servicio.es_modelo_real:
        pytest.skip("Requiere artifacts/model.joblib entrenado")

    cliente_guion = ClienteGuion([
        Ruta(especialista="auditoria_resena", confianza=0.96, motivo="Reseña gastronómica para analizar"),
        guion_herramienta("clasificar_resena_ml", {"texto": "La comida estuvo deliciosa y el servicio excelente."}),
        guion_texto("La reseña es positiva (modelo ML real). Sugiero agradecer al cliente."),
    ])

    agente = CopilotoRestaurantes(servicio=servicio, config=_config_temporal(tmp_path), cliente=cliente_guion)
    res = agente.consultar("Analiza: La comida estuvo deliciosa y el servicio excelente.")

    assert res.estado == "COMPLETED"
    assert res.ruta == "auditoria_resena"
    assert res.clasificacion_ml is not None
    assert res.clasificacion_ml["clase"] == "positivo"
    assert res.propuesta_pendiente is None
    assert res.traza["herramientas_ejecutadas"][0]["nombre"] == "clasificar_resena_ml"
    assert res.traza["herramientas_ejecutadas"][0]["es_error"] is False


def test_escenario_1b_resena_negativa_activa_hitl_y_aprueba(tmp_path: Path):
    """Escenario 1 (Negativa) + Patrón 9 (HITL): pausa, aprueba y persiste acción operativa."""
    servicio = ServicioPrediccion()
    if not servicio.es_modelo_real:
        pytest.skip("Requiere artifacts/model.joblib entrenado")

    resena = "Pésimo servicio, tardaron una hora y la comida llegó fría."
    cliente_guion = ClienteGuion([
        Ruta(especialista="auditoria_resena", confianza=0.95, motivo="Queja de cliente"),
        guion_herramienta("clasificar_resena_ml", {"texto": resena}),
        guion_herramienta(
            "registrar_accion_operativa",
            {
                "sucursal": "Norte",
                "tipo_accion": "alerta_servicio",
                "prioridad": "alta",
                "resumen_diagnostico": "Demora y comida fría detectadas.",
                "borrador_respuesta_cliente": "Lamentamos mucho lo ocurrido en su visita.",
            },
        ),
        guion_texto("Acción operativa registrada tras la aprobación del gerente."),
    ])

    cfg = _config_temporal(tmp_path)
    agente = CopilotoRestaurantes(servicio=servicio, config=cfg, cliente=cliente_guion)

    # 1. Ejecución inicial -> pausa en HITL
    res_pausa = agente.consultar(f"Sucursal Norte: {resena}")
    assert res_pausa.estado == "WAITING_APPROVAL"
    assert res_pausa.clasificacion_ml["clase"] == "negativo"
    assert res_pausa.propuesta_pendiente is not None
    chk_id = res_pausa.propuesta_pendiente.checkpoint_id
    assert (cfg.dir_checkpoints / f"{chk_id}.json").exists()

    # 2. Reanudación con edición humana
    res_final = agente.reanudar(
        checkpoint_id=chk_id,
        decision="editar",
        cambios={"borrador_respuesta_cliente": "Disculpa personalizada con cortesía en tu próxima visita."},
        revisor="Kelly Duran",
    )
    assert res_final.estado == "COMPLETED"
    assert res_final.accion_registrada is not None
    assert "Disculpa personalizada" in res_final.accion_registrada["borrador_respuesta_cliente"]
    assert cfg.ruta_acciones.exists()
    assert cfg.ruta_auditoria.exists()
    assert not (cfg.dir_checkpoints / f"{chk_id}.json").exists()


def test_hitl_rechazo_no_registra_accion(tmp_path: Path):
    """Si la persona rechaza en HITL, no se ejecuta registrar_accion_operativa."""
    servicio = ServicioPrediccion()
    if not servicio.es_modelo_real:
        pytest.skip("Requiere artifacts/model.joblib entrenado")

    cliente_guion = ClienteGuion([
        Ruta(especialista="auditoria_resena", confianza=0.92, motivo="Queja"),
        guion_herramienta("clasificar_resena_ml", {"texto": "Malo el servicio y muy lento."}),
        guion_herramienta(
            "registrar_accion_operativa",
            {
                "sucursal": "General",
                "tipo_accion": "alerta_servicio",
                "prioridad": "media",
                "resumen_diagnostico": "Lentitud.",
                "borrador_respuesta_cliente": "Disculpas.",
            },
        ),
        guion_texto("Entendido, la acción fue rechazada y no se registró."),
    ])

    cfg = _config_temporal(tmp_path)
    agente = CopilotoRestaurantes(servicio=servicio, config=cfg, cliente=cliente_guion)
    pausa = agente.consultar("Malo el servicio y muy lento.")
    final = agente.reanudar(
        checkpoint_id=pausa.propuesta_pendiente.checkpoint_id,
        decision="rechazar",
        motivo="Ya fue resuelto en caja",
        revisor="Gerente",
    )

    assert final.estado == "COMPLETED"
    assert final.accion_registrada is None
    assert not cfg.ruta_acciones.exists()
    audit_lines = cfg.ruta_auditoria.read_text(encoding="utf-8").strip().splitlines()
    assert json.loads(audit_lines[-1])["decision"] == "rechazar"


def test_escenario_2_ruta_consulta_lotes_y_alertas(tmp_path: Path):
    """Escenario 2: solicitud válida que activa una ruta distinta (consulta_lotes)."""
    servicio = ServicioPrediccion()
    # Asegurar que exista al menos un lote real usando el mismo flujo del servicio
    csv_bytes = (
        "reseña,sucursal\n"
        "Comida fría y pésimo servicio,Norte\n"
        "Todo excelente y muy rico,Sur\n"
    ).encode("utf-8")
    lote_resp, _, _ = servicio.procesar_archivo_tabular(csv_bytes, "demo_agente.csv")

    cliente_guion = ClienteGuion([
        Ruta(especialista="consulta_lotes", confianza=0.94, motivo="Consulta de alertas por sucursal"),
        guion_herramienta("consultar_alertas_lote", {"batch_id": lote_resp.batch_id}),
        guion_texto(f"El lote {lote_resp.batch_id} tiene alertas en sucursal Norte."),
    ])

    agente = CopilotoRestaurantes(servicio=servicio, config=_config_temporal(tmp_path), cliente=cliente_guion)
    res = agente.consultar(f"Revisa las alertas por sucursal del lote {lote_resp.batch_id}")

    assert res.estado == "COMPLETED"
    assert res.ruta == "consulta_lotes"
    assert res.traza["herramientas_ejecutadas"][0]["nombre"] == "consultar_alertas_lote"
    assert res.traza["herramientas_ejecutadas"][0]["es_error"] is False


def test_escenario_3_solicitud_incompleta_pide_informacion(tmp_path: Path):
    """Escenario 3: solicitud incompleta que exige pedir información adicional."""
    servicio = ServicioPrediccion()
    cliente_guion = ClienteGuion([
        Ruta(
            especialista="aclaracion",
            confianza=0.85,
            motivo="Falta el texto de la reseña",
            dato_faltante="el texto de la reseña del cliente",
        )
    ])

    agente = CopilotoRestaurantes(servicio=servicio, config=_config_temporal(tmp_path), cliente=cliente_guion)
    res = agente.consultar("Por favor analiza esta reseña.")

    assert res.estado == "NEEDS_INFO"
    assert res.ruta == "aclaracion"
    assert len(res.traza["herramientas_ejecutadas"]) == 0
    assert "texto de la reseña" in res.respuesta.lower()


def test_escenario_4_solicitud_fuera_de_alcance(tmp_path: Path):
    """Escenario 4: solicitud fuera del dominio Opiniómetro."""
    servicio = ServicioPrediccion()
    cliente_guion = ClienteGuion([
        Ruta(
            especialista="fuera_de_alcance",
            confianza=0.98,
            motivo="Pregunta de cultura general ajena a restaurantes",
        )
    ])

    agente = CopilotoRestaurantes(servicio=servicio, config=_config_temporal(tmp_path), cliente=cliente_guion)
    res = agente.consultar("¿Cuál es la capital de Francia?")

    assert res.estado == "OUT_OF_SCOPE"
    assert res.ruta == "fuera_de_alcance"
    assert len(res.traza["herramientas_ejecutadas"]) == 0
    assert "fuera de mi alcance" in res.respuesta.lower()


def test_escenario_5_fallo_servicio_prediccion_respuesta_clara(tmp_path: Path):
    """Escenario 5: si el modelo ML real no está disponible o falla, no usa heurístico y reporta claro."""
    servicio_caido = ServicioPrediccion(ruta_modelo=tmp_path / "no_existe.joblib")
    assert not servicio_caido.es_modelo_real

    cliente_guion = ClienteGuion([
        Ruta(especialista="auditoria_resena", confianza=0.95, motivo="Reseña para clasificar"),
        guion_herramienta("clasificar_resena_ml", {"texto": "La comida estuvo deliciosa."}),
        guion_texto("El servicio de clasificación ML no está disponible actualmente porque falta el modelo entrenado."),
    ])

    agente = CopilotoRestaurantes(
        servicio=servicio_caido,
        config=_config_temporal(tmp_path),
        cliente=cliente_guion,
    )
    res = agente.consultar("Analiza: La comida estuvo deliciosa.")

    assert res.estado == "ERROR"
    assert res.clasificacion_ml is None
    assert res.traza["herramientas_ejecutadas"][0]["es_error"] is True
    assert len(res.traza["errores"]) >= 1
    assert "no está disponible" in res.respuesta.lower()


def test_validacion_limites_entrada(tmp_path: Path):
    """Valida que entradas vacías o sin caracteres alfabéticos sean rechazadas antes de llamar al LLM."""
    servicio = ServicioPrediccion()
    cliente_guion = ClienteGuion([])  # No debería hacer ninguna llamada al LLM
    agente = CopilotoRestaurantes(servicio=servicio, config=_config_temporal(tmp_path), cliente=cliente_guion)

    res = agente.consultar("12345 ???")
    assert res.estado == "NEEDS_INFO"
    assert len(cliente_guion.llamadas_realizadas) == 0


def test_continuacion_con_historial_tras_aclaracion(tmp_path: Path):
    """Si el usuario responde tras una aclaración, el contexto previo viaja al enrutador."""
    servicio = ServicioPrediccion()
    if not servicio.es_modelo_real:
        pytest.skip("Requiere artifacts/model.joblib entrenado")

    cliente_guion = ClienteGuion([
        Ruta(especialista="auditoria_resena", confianza=0.95, motivo="Usuario entregó la reseña solicitada"),
        guion_herramienta("clasificar_resena_ml", {"texto": "El ceviche estuvo increíble."}),
        guion_texto("Reseña positiva confirmada con el modelo real."),
    ])

    agente = CopilotoRestaurantes(servicio=servicio, config=_config_temporal(tmp_path), cliente=cliente_guion)
    res = agente.consultar(
        "El ceviche estuvo increíble.",
        historial=[
            {"rol": "user", "texto": "Analiza esta reseña"},
            {"rol": "assistant", "texto": "Por favor indícame el texto de la reseña."},
        ],
    )

    assert res.estado == "COMPLETED"
    assert res.clasificacion_ml["clase"] == "positivo"
    # Verificar que el router recibió el contexto previo
    primer_mensaje_router = cliente_guion.llamadas_realizadas[0]["mensajes"]
    assert "Contexto previo" in primer_mensaje_router



def test_endpoints_fastapi_agente_integracion(tmp_path: Path):
    """Verifica POST /api/v1/agent/consultar, /aprobar y GET /traces usando TestClient."""
    with TestClient(app) as client:
        agente_original = app.state.agente
        try:
            servicio = ServicioPrediccion()
            if not servicio.es_modelo_real:
                pytest.skip("Requiere artifacts/model.joblib entrenado")
            cliente_guion = ClienteGuion([
                Ruta(especialista="auditoria_resena", confianza=0.93, motivo="Queja en mesa"),
                guion_herramienta("clasificar_resena_ml", {"texto": "Horrible atención y comida fría."}),
                guion_herramienta(
                    "registrar_accion_operativa",
                    {
                        "sucursal": "Centro",
                        "tipo_accion": "alerta_cocina",
                        "prioridad": "alta",
                        "resumen_diagnostico": "Comida fría.",
                        "borrador_respuesta_cliente": "Lamentamos la mala experiencia.",
                    },
                ),
                guion_texto("Acción aprobada y registrada desde la API."),
            ])
            app.state.agente = CopilotoRestaurantes(
                servicio=servicio,
                config=_config_temporal(tmp_path),
                cliente=cliente_guion,
            )

            resp = client.post(
                "/api/v1/agent/consultar",
                json={"mensaje": "En Centro: Horrible atención y comida fría."},
            )
            assert resp.status_code == 200
            data = resp.json()
            assert data["estado"] == "WAITING_APPROVAL"
            chk_id = data["propuesta_pendiente"]["checkpoint_id"]

            resp_ap = client.post(
                "/api/v1/agent/aprobar",
                json={"checkpoint_id": chk_id, "decision": "aprobar", "revisor": "Kelly"},
            )
            assert resp_ap.status_code == 200
            assert resp_ap.json()["estado"] == "COMPLETED"
            assert resp_ap.json()["accion_registrada"]["sucursal"] == "Centro"

            resp_traces = client.get("/api/v1/agent/traces?limite=5")
            assert resp_traces.status_code == 200
            assert len(resp_traces.json()) >= 1
        finally:
            app.state.agente = agente_original


def test_consultar_archivo_nuevo_analiza_solo_ese_lote(tmp_path: Path):
    """Subir un archivo CSV directo al agente procesa y consulta únicamente ese batch_id."""
    import re

    servicio = ServicioPrediccion()
    if not servicio.es_modelo_real:
        pytest.skip("Requiere artifacts/model.joblib entrenado")

    def responder_dinamico(tipo, mensajes, opciones):
        if tipo == "estructurado":
            return Ruta(
                especialista="consulta_lotes",
                confianza=0.97,
                motivo="Archivo recién subido para análisis de alertas",
            )
        # Primera llamada de herramienta: extraer el batch_id real asignado al archivo
        if len(mensajes) == 1:
            texto = mensajes[0]["content"]
            match = re.search(r"batch_id='([a-f0-9]+)'", texto)
            assert match is not None
            bid = match.group(1)
            # Verificar que cuando hay archivo adjunto solo se expone consultar_alertas_lote
            nombres_tools = [h.nombre for h in opciones.get("herramientas") or []]
            assert nombres_tools == ["consultar_alertas_lote"]
            return guion_herramienta("consultar_alertas_lote", {"batch_id": bid})
        return guion_texto("Archivo recién subido analizado con éxito.")

    with TestClient(app) as client:
        agente_original = app.state.agente
        try:
            app.state.agente = CopilotoRestaurantes(
                servicio=servicio,
                config=_config_temporal(tmp_path),
                cliente=ClienteGuion(responder=responder_dinamico),
            )
            csv_bytes = (
                "reseña,sucursal\n"
                "Pésima experiencia, comida fría y demora,Norte\n"
                "Excelente comida y atención muy amable,Sur\n"
            ).encode("utf-8")

            resp = client.post(
                "/api/v1/agent/consultar-archivo",
                files={"file": ("mi_nuevo_lote.csv", csv_bytes, "text/csv")},
                data={"mensaje": "Resume las alertas de este archivo nuevo"},
            )
            assert resp.status_code == 200
            data = resp.json()
            assert data["estado"] == "COMPLETED"
            assert data["lote_adjunto"] is not None
            assert data["lote_adjunto"]["nombre_archivo"] == "mi_nuevo_lote.csv"
            assert data["lote_adjunto"]["total_filas"] == 2
            tools = data["traza"]["herramientas_ejecutadas"]
            assert len(tools) == 1
            assert tools[0]["nombre"] == "consultar_alertas_lote"
            assert tools[0]["argumentos"]["batch_id"] == data["lote_adjunto"]["batch_id"]
        finally:
            app.state.agente = agente_original


def test_consultar_archivo_falla_sin_modelo_real(tmp_path: Path):
    """Si falta model.joblib, consultar_archivo devuelve ERROR sin respaldo heurístico."""
    servicio_caido = ServicioPrediccion(ruta_modelo=tmp_path / "inexistente.joblib")
    agente = CopilotoRestaurantes(
        servicio=servicio_caido,
        config=_config_temporal(tmp_path),
        cliente=ClienteGuion([]),
    )
    csv_bytes = "reseña,sucursal\nMuy rica comida,Centro\n".encode("utf-8")
    res = agente.consultar_archivo(csv_bytes, "lote_sin_modelo.csv")
    assert res.estado == "ERROR"
    assert res.lote_adjunto is None
    assert "no está disponible" in res.respuesta.lower()
    assert len(res.traza["errores"]) >= 1


def test_consultar_archivo_rechaza_extension_invalida():
    """POST /api/v1/agent/consultar-archivo rechaza extensiones no soportadas con 400."""
    with TestClient(app) as client:
        resp = client.post(
            "/api/v1/agent/consultar-archivo",
            files={"file": ("notas.txt", b"contenido cualquiera", "text/plain")},
        )
        assert resp.status_code == 400

