"""Traza auditable estructurada de ejecuciones del agente.

Registra cada paso (validación, ruta seleccionada, llamadas a herramientas,
resultados, pausas humanas y errores) en memoria y en disco (JSON) para
poder mostrarlo en la web y reproducir las evidencias del informe.
"""

from __future__ import annotations

import json
import uuid
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Any


@dataclass
class EventoTraza:
    """Un evento individual en la ejecución del agente."""

    paso: int
    tipo: str  # validacion | router | pensamiento | tool_call | tool_result | hitl_pause | hitl_decision | respuesta | error
    titulo: str
    detalle: dict[str, Any] = field(default_factory=dict)
    timestamp: str = field(default_factory=lambda: datetime.now().strftime("%Y-%m-%d %H:%M:%S"))

    def a_dict(self) -> dict[str, Any]:
        return {
            "paso": self.paso,
            "tipo": self.tipo,
            "titulo": self.titulo,
            "detalle": self.detalle,
            "timestamp": self.timestamp,
        }


@dataclass
class RegistroHerramientaEjecutada:
    """Resumen compacto de una herramienta invocada durante la sesión."""

    nombre: str
    argumentos: dict[str, Any]
    resultado_resumen: str
    es_error: bool
    nivel_riesgo: str

    def a_dict(self) -> dict[str, Any]:
        return {
            "nombre": self.nombre,
            "argumentos": self.argumentos,
            "resultado_resumen": self.resultado_resumen,
            "es_error": self.es_error,
            "nivel_riesgo": self.nivel_riesgo,
        }


class TrazaEjecucion:
    """Bitácora completa de una consulta al agente."""

    def __init__(self, mensaje_usuario: str, trace_id: str | None = None) -> None:
        # Identificador corto de 8 caracteres para ubicar fácilmente la traza en disco y UI
        self.trace_id = trace_id or str(uuid.uuid4())[:8]
        self.fecha_inicio = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        self.mensaje_usuario = mensaje_usuario
        self.ruta_seleccionada: str | None = None
        self.confianza_router: float | None = None
        self.motivo_router: str | None = None
        self.estado_final: str = "IN_PROGRESS"
        self.eventos: list[EventoTraza] = []
        self.herramientas_ejecutadas: list[RegistroHerramientaEjecutada] = []
        self.errores: list[str] = []
        self.tiempo_ms: float = 0.0
        self.uso_tokens: dict[str, Any] = {}

    def agregar(self, tipo: str, titulo: str, **detalle: Any) -> None:
        """Agrega un evento numerado secuencialmente; si es de tipo error lo anota en errores."""
        paso = len(self.eventos) + 1
        self.eventos.append(EventoTraza(paso=paso, tipo=tipo, titulo=titulo, detalle=detalle))
        if tipo == "error":
            msg = str(detalle.get("error") or titulo)
            self.errores.append(msg)

    def registrar_herramienta(
        self,
        nombre: str,
        argumentos: dict[str, Any],
        resultado: str,
        es_error: bool,
        nivel_riesgo: str,
    ) -> None:
        """Guarda un resumen truncado a 500 caracteres de la ejecución de cada herramienta."""
        recorte = resultado if len(resultado) <= 500 else resultado[:500] + "…"
        self.herramientas_ejecutadas.append(
            RegistroHerramientaEjecutada(
                nombre=nombre,
                argumentos=argumentos,
                resultado_resumen=recorte,
                es_error=es_error,
                nivel_riesgo=nivel_riesgo,
            )
        )
        if es_error:
            self.errores.append(f"{nombre}: {recorte}")

    def a_dict(self) -> dict[str, Any]:
        """Convierte toda la traza a diccionario serializable para el frontend y el JSON en disco."""
        return {
            "trace_id": self.trace_id,
            "fecha_inicio": self.fecha_inicio,
            "mensaje_usuario": self.mensaje_usuario,
            "ruta_seleccionada": self.ruta_seleccionada,
            "confianza_router": self.confianza_router,
            "motivo_router": self.motivo_router,
            "estado_final": self.estado_final,
            "tiempo_ms": self.tiempo_ms,
            "uso_tokens": self.uso_tokens,
            "herramientas_ejecutadas": [h.a_dict() for h in self.herramientas_ejecutadas],
            "errores": self.errores,
            "eventos": [e.a_dict() for e in self.eventos],
        }

    def guardar(self, dir_trazas: Path) -> Path:
        """Escribe la traza completa en artifacts/agent_traces/<trace_id>.json."""
        dir_trazas.mkdir(parents=True, exist_ok=True)
        ruta = dir_trazas / f"{self.trace_id}.json"
        with open(ruta, "w", encoding="utf-8") as f:
            json.dump(self.a_dict(), f, ensure_ascii=False, indent=2)
        return ruta

    @classmethod
    def desde_dict(cls, data: dict[str, Any]) -> TrazaEjecucion:
        """Reconstruye una instancia TrazaEjecucion al reanudar un checkpoint HITL."""
        traza = cls(data.get("mensaje_usuario", ""), trace_id=data.get("trace_id"))
        traza.fecha_inicio = data.get("fecha_inicio", traza.fecha_inicio)
        traza.ruta_seleccionada = data.get("ruta_seleccionada")
        traza.confianza_router = data.get("confianza_router")
        traza.motivo_router = data.get("motivo_router")
        traza.estado_final = data.get("estado_final", "IN_PROGRESS")
        traza.tiempo_ms = float(data.get("tiempo_ms", 0.0))
        traza.uso_tokens = dict(data.get("uso_tokens", {}))
        traza.errores = list(data.get("errores", []))
        for ev in data.get("eventos", []):
            traza.eventos.append(
                EventoTraza(
                    paso=ev["paso"],
                    tipo=ev["tipo"],
                    titulo=ev["titulo"],
                    detalle=ev.get("detalle", {}),
                    timestamp=ev.get("timestamp", ""),
                )
            )
        for h in data.get("herramientas_ejecutadas", []):
            traza.herramientas_ejecutadas.append(
                RegistroHerramientaEjecutada(
                    nombre=h["nombre"],
                    argumentos=h.get("argumentos", {}),
                    resultado_resumen=h.get("resultado_resumen", ""),
                    es_error=bool(h.get("es_error", False)),
                    nivel_riesgo=h.get("nivel_riesgo", "automático"),
                )
            )
        return traza
