"""Configuración del agente de IA para Opiniómetro de Restaurantes."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import dotenv_values

from src.config import ARTIFACTS_DIR, BASE_DIR

MODELO_GEMINI_DEFECTO = "gemini-3.5-flash"
MODELO_ROUTER_DEFECTO = "gemini-3.5-flash-lite"


@dataclass(frozen=True)
class ConfigAgente:
    """Parámetros de ejecución, modelos y rutas de persistencia del agente."""

    api_key: str
    modelo: str = MODELO_GEMINI_DEFECTO
    modelo_rapido: str = MODELO_ROUTER_DEFECTO
    max_vueltas: int = 5
    umbral_router: float = 0.60
    max_caracteres_entrada: int = 4000
    dir_trazas: Path = ARTIFACTS_DIR / "agent_traces"
    dir_checkpoints: Path = ARTIFACTS_DIR / "agent_checkpoints"
    ruta_acciones: Path = ARTIFACTS_DIR / "agent_actions.jsonl"
    ruta_auditoria: Path = ARTIFACTS_DIR / "agent_audit.jsonl"


def cargar_config_agente(
    ruta_env: Path | None = None,
    *,
    dir_artefactos: Path | None = None,
) -> ConfigAgente:
    """Carga la configuración desde .env y variables de entorno sin fallar si falta la API key."""
    archivo_env = ruta_env or (BASE_DIR / ".env")
    valores: dict[str, str] = {}
    if archivo_env.exists():
        valores.update({k: v for k, v in dotenv_values(archivo_env).items() if v})
    valores.update({k: v for k, v in os.environ.items() if v})

    api_key = (
        valores.get("GEMINI_API_KEY")
        or valores.get("GOOGLE_API_KEY")
        or ""
    ).strip()

    base_art = dir_artefactos or ARTIFACTS_DIR
    return ConfigAgente(
        api_key=api_key,
        modelo=valores.get("MODELO_AGENTE", MODELO_GEMINI_DEFECTO),
        modelo_rapido=valores.get("MODELO_ROUTER", MODELO_ROUTER_DEFECTO),
        max_vueltas=int(valores.get("AGENTE_MAX_VUELTAS", "5")),
        umbral_router=float(valores.get("AGENTE_UMBRAL_ROUTER", "0.60")),
        dir_trazas=base_art / "agent_traces",
        dir_checkpoints=base_art / "agent_checkpoints",
        ruta_acciones=base_art / "agent_actions.jsonl",
        ruta_auditoria=base_art / "agent_audit.jsonl",
    )
