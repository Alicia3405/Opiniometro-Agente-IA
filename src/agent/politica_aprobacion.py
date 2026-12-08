"""Patrón 9 · Human in the loop: política de riesgo en código, checkpoint y auditoría.

Adaptado de `patrones-agenticos/09-human-in-the-loop`:
- La política vive en código (no en el prompt), por lo que el LLM no puede saltársela.
- Las herramientas de solo lectura se ejecutan de forma automática.
- Las acciones con efecto operativo (`registrar_accion_operativa`) pausan la ejecución
  guardando un punto de control JSON en disco hasta que una persona apruebe, edite o rechace.
"""

from __future__ import annotations

import json
import uuid
from datetime import datetime
from enum import Enum
from pathlib import Path
from typing import Any


class NivelRiesgo(str, Enum):
    AUTOMATICO = "automático"
    APROBAR = "aprobar"


HERRAMIENTAS_LECTURA = {
    "clasificar_resena_ml",
    "listar_lotes_recientes",
    "consultar_alertas_lote",
    "consultar_metricas_modelo",
}


class PoliticaAprobacion:
    """Evalúa el riesgo de cada llamada a herramienta con reglas deterministas."""

    def evaluar(self, nombre_herramienta: str, entrada: dict[str, Any]) -> NivelRiesgo:
        if nombre_herramienta in HERRAMIENTAS_LECTURA:
            return NivelRiesgo.AUTOMATICO
        if nombre_herramienta == "registrar_accion_operativa":
            return NivelRiesgo.APROBAR
        # Cualquier herramienta no listada se frena por seguridad
        return NivelRiesgo.APROBAR


class PuntoDeControl:
    """Persiste el estado pausado del agente en disco para reanudarlo desde la API web."""

    def __init__(self, dir_checkpoints: Path) -> None:
        self.dir_checkpoints = dir_checkpoints

    def guardar(self, estado: dict[str, Any]) -> str:
        checkpoint_id = estado.get("checkpoint_id") or f"chk_{uuid.uuid4().hex[:8]}"
        estado["checkpoint_id"] = checkpoint_id
        self.dir_checkpoints.mkdir(parents=True, exist_ok=True)
        ruta = self.dir_checkpoints / f"{checkpoint_id}.json"
        with open(ruta, "w", encoding="utf-8") as f:
            json.dump(estado, f, ensure_ascii=False, indent=2)
        return checkpoint_id

    def cargar(self, checkpoint_id: str) -> dict[str, Any] | None:
        ruta = self.dir_checkpoints / f"{checkpoint_id}.json"
        if not ruta.exists():
            return None
        with open(ruta, "r", encoding="utf-8") as f:
            return json.load(f)

    def borrar(self, checkpoint_id: str) -> None:
        ruta = self.dir_checkpoints / f"{checkpoint_id}.json"
        if ruta.exists():
            ruta.unlink()


class AuditoriaHITL:
    """Bitácora JSONL de solo agregar con las decisiones humanas."""

    def __init__(self, ruta_auditoria: Path) -> None:
        self.ruta_auditoria = ruta_auditoria

    def registrar(
        self,
        *,
        checkpoint_id: str,
        herramienta: str,
        decision: str,
        revisor: str,
        motivo: str | None = None,
        argumentos_finales: dict[str, Any] | None = None,
    ) -> None:
        self.ruta_auditoria.parent.mkdir(parents=True, exist_ok=True)
        entrada = {
            "timestamp": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            "checkpoint_id": checkpoint_id,
            "herramienta": herramienta,
            "decision": decision,
            "revisor": revisor,
            "motivo": motivo,
            "argumentos_finales": argumentos_finales,
        }
        with open(self.ruta_auditoria, "a", encoding="utf-8") as f:
            f.write(json.dumps(entrada, ensure_ascii=False) + "\n")
