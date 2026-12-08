"""Router FastAPI para el Agente de IA (Copiloto Operativo de Opiniómetro).

Endpoints:
- POST /api/v1/agent/consultar: Ejecuta una consulta pasando por Router -> Especialista (Tool Use) -> HITL.
- POST /api/v1/agent/aprobar: Reanuda una acción pausada por Human in the loop.
- GET /api/v1/agent/traces: Lista las últimas trazas de ejecución guardadas en disco.
"""

from __future__ import annotations

import json
from dataclasses import asdict
from typing import Any, List

from fastapi import APIRouter, Depends, HTTPException, Query, status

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
    propuesta_dto = None
    if resultado.propuesta_pendiente is not None:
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
    historial_dicts = [m.model_dump() for m in request.historial] if request.historial else None
    resultado = agente.consultar(request.mensaje, historial=historial_dicts)
    return _a_dto(resultado)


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
