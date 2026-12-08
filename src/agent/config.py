"""Configuración del agente de IA para Opiniómetro de Restaurantes."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import dotenv_values

from src.config import ARTIFACTS_DIR, BASE_DIR

# Modelos por defecto en Google Gemini:
# - modelo principal: razonamiento y llamadas a herramientas (tool use)
# - modelo rápido: clasificación ligera de intención en el enrutador (y respaldo rápido)
MODELO_GEMINI_DEFECTO = "gemini-3.5-flash"
MODELO_ROUTER_DEFECTO = "gemini-3.5-flash-lite"


@dataclass(frozen=True)
class ConfigAgente:
    """Parámetros de ejecución, modelos y rutas de persistencia del agente."""

    api_key: str                                    # Clave GEMINI_API_KEY / GOOGLE_API_KEY
    modelo: str = MODELO_GEMINI_DEFECTO             # LLM usado por los especialistas
    modelo_rapido: str = MODELO_ROUTER_DEFECTO      # LLM usado por el enrutador (Patrón 7)
    max_vueltas: int = 5                            # Límite duro de iteraciones para evitar bucles infinitos
    umbral_router: float = 0.60                     # Confianza mínima para derivar sin pedir aclaración
    max_caracteres_entrada: int = 4000              # Límite máximo de longitud en la consulta del usuario
    dir_trazas: Path = ARTIFACTS_DIR / "agent_traces"           # Carpeta donde se guardan las trazas JSON
    dir_checkpoints: Path = ARTIFACTS_DIR / "agent_checkpoints" # Carpeta para pausas HITL (Patrón 9)
    ruta_acciones: Path = ARTIFACTS_DIR / "agent_actions.jsonl" # Registro de acciones operativas aprobadas
    ruta_auditoria: Path = ARTIFACTS_DIR / "agent_audit.jsonl"  # Bitácora de decisiones humanas (aprobar/editar/rechazar)


def cargar_config_agente(
    ruta_env: Path | None = None,
    *,
    dir_artefactos: Path | None = None,
) -> ConfigAgente:
    """Carga la configuración desde .env y variables de entorno sin fallar si falta la API key."""
    # Prioridad: variables de entorno del sistema operativo > valores definidos en .env
    archivo_env = ruta_env or (BASE_DIR / ".env")
    valores: dict[str, str] = {}
    if archivo_env.exists():
        valores.update({k: v for k, v in dotenv_values(archivo_env).items() if v})
    valores.update({k: v for k, v in os.environ.items() if v})

    # Se acepta tanto GEMINI_API_KEY como GOOGLE_API_KEY para compatibilidad con el SDK
    api_key = (
        valores.get("GEMINI_API_KEY")
        or valores.get("GOOGLE_API_KEY")
        or ""
    ).strip()

    # Permite redirigir la carpeta artifacts (muy útil en pruebas automatizadas con tmp_path)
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
