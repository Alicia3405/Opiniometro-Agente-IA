"""Router FastAPI para el Agente de IA (Copiloto Operativo de Opiniómetro).

Endpoints:
- POST /api/v1/agent/consultar: Ejecuta una consulta pasando por Router -> Especialista (Tool Use) -> HITL.
- POST /api/v1/agent/aprobar: Reanuda una acción pausada por Human in the loop.
- GET /api/v1/agent/traces: Lista las últimas trazas de ejecución guardadas en disco.
"""

from __future__ import annotations

import json
from dataclasses import asdict
from typing import Any, List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status

from api.dependencies import obtener_agente_copiloto
from api.schemas import (
    AgenteAprobacionRequest,
    AgenteConsultaRequest,
    AgenteResponse,
    PropuestaPendienteDTO,
)
from src.agent.agente import CopilotoRestaurantes, ResultadoAgente

router = APIRouter(prefix="/agent", tags=["Agente de IA (Copiloto Operativo)"])


def _a_dto(resultado: ResultadoAgente) -> AgenteResponse:
    """Convierte el objeto interno ResultadoAgente en el DTO JSON público de FastAPI."""
    propuesta_dto = None
    if resultado.propuesta_pendiente is not None:
        # Traduce la dataclass PropuestaPendiente al esquema Pydantic PropuestaPendienteDTO
        propuesta_dto = PropuestaPendienteDTO(**asdict(resultado.propuesta_pendiente))
    return AgenteResponse(
        estado=resultado.estado,
        respuesta=resultado.respuesta,
        ruta=resultado.ruta,
        confianza_router=resultado.confianza_router,
        motivo_router=resultado.motivo_router,
        clasificacion_ml=resultado.clasificacion_ml,
        propuesta_pendiente=propuesta_dto,
        accion_registrada=resultado.accion_registrada,
        lote_adjunto=resultado.lote_adjunto,
        traza=resultado.traza,
    )


@router.post(
    "/consultar",
    response_model=AgenteResponse,
    status_code=status.HTTP_200_OK,
    summary="Consultar al Copiloto Operativo de Opiniómetro",
    description=(
        "Enruta la solicitud (Patrón 7), invoca herramientas reales como el modelo ML del primer parcial "
        "(Patrón 1) y pausa acciones de impacto para aprobación humana (Patrón 9), devolviendo la traza completa."
    ),
)
def consultar_agente(
    request: AgenteConsultaRequest,
    agente: CopilotoRestaurantes = Depends(obtener_agente_copiloto),
) -> AgenteResponse:
    """Recibe una consulta en lenguaje natural (con historial opcional) y ejecuta el agente."""
    # Serializa cada mensaje de historial a dict simple antes de pasarlo al orquestador
    historial_dicts = [m.model_dump() for m in request.historial] if request.historial else None
    resultado = agente.consultar(request.mensaje, historial=historial_dicts)
    return _a_dto(resultado)


@router.post(
    "/consultar-archivo",
    response_model=AgenteResponse,
    status_code=status.HTTP_200_OK,
    summary="Subir un archivo CSV o Excel directamente al Copiloto IA para analizar solo ese lote",
    description=(
        "Procesa el archivo recién subido usando el modelo ML real del primer parcial (sin heurístico) "
        "y ejecuta el agente acotado exclusivamente al batch_id recién generado."
    ),
)
async def consultar_agente_con_archivo(
    file: UploadFile = File(..., description="Archivo .csv o .xlsx con reseñas."),
    mensaje: Optional[str] = Form(default=None),
    agente: CopilotoRestaurantes = Depends(obtener_agente_copiloto),
) -> AgenteResponse:
    """Endpoint multipart que procesa un .csv/.xlsx con el ML real y ejecuta el agente solo sobre ese lote."""
    # 1. Validar extensión permitida antes de leer bytes
    nombre = (file.filename or "").strip()
    nombre_lower = nombre.lower()
    if not (nombre_lower.endswith(".csv") or nombre_lower.endswith(".xlsx") or nombre_lower.endswith(".xls")):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Formato no soportado. Proporciona un archivo .csv o .xlsx.",
        )

    # 2. Leer contenido y rechazar archivos vacíos con HTTP 400
    contenido = await file.read()
    if not contenido or len(contenido.strip()) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="El archivo proporcionado está vacío.",
        )

    # 3. Delegar al orquestador (procesa con permitir_respaldo=False y acota al nuevo batch_id)
    try:
        resultado = agente.consultar_archivo(contenido, nombre, mensaje_usuario=mensaje)
        return _a_dto(resultado)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"No se pudo procesar el archivo: {exc}",
        )


@router.post(
    "/aprobar",
    response_model=AgenteResponse,
    status_code=status.HTTP_200_OK,
    summary="Aprobar, editar o rechazar una acción pausada (Human in the loop)",
    description="Reanuda un punto de control guardado en disco aplicando la decisión del usuario.",
)
def aprobar_accion_agente(
    request: AgenteAprobacionRequest,
    agente: CopilotoRestaurantes = Depends(obtener_agente_copiloto),
) -> AgenteResponse:
    """Recibe la decisión humana (aprobar, editar o rechazar) y reanuda el checkpoint HITL."""
    try:
        resultado = agente.reanudar(
            checkpoint_id=request.checkpoint_id,
            decision=request.decision,
            cambios=request.cambios,
            motivo=request.motivo,
            revisor=request.revisor,
        )
        return _a_dto(resultado)
    except KeyError as exc:
        # Si el checkpoint no existe o ya fue resuelto, devuelve 404
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        )


@router.get(
    "/traces",
    response_model=List[dict[str, Any]],
    status_code=status.HTTP_200_OK,
    summary="Listar trazas recientes del agente",
    description="Devuelve los registros JSON recientes de ejecución para auditoría y reproducibilidad.",
)
def listar_trazas_agente(
    limite: int = Query(default=10, ge=1, le=50),
    agente: CopilotoRestaurantes = Depends(obtener_agente_copiloto),
) -> List[dict[str, Any]]:
    """Lee y ordena de más reciente a más antigua las trazas JSON guardadas en disco."""
    dir_trazas = agente.config.dir_trazas
    if not dir_trazas.exists():
        return []
    archivos = sorted(
        dir_trazas.glob("*.json"),
        key=lambda p: p.stat().st_mtime,
        reverse=True,
    )[:limite]
    trazas: List[dict[str, Any]] = []
    for ruta in archivos:
        try:
            trazas.append(json.loads(ruta.read_text(encoding="utf-8")))
        except Exception:
            continue
    return trazas
