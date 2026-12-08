"""Patrón 7 · Router y especialistas para Opiniómetro de Restaurantes.

Clasifica la intención de entrada usando salida estructurada (Pydantic)
y aplica un umbral de confianza en código antes de derivar al flujo especialista.
"""

from __future__ import annotations

from typing import Any, Literal, Optional

from pydantic import BaseModel, Field

# Nombres literales permitidos como destino del enrutador (evita rutas inventadas por el LLM)
NombreRuta = Literal[
    "auditoria_resena",
    "consulta_lotes",
    "aclaracion",
    "fuera_de_alcance",
]

# Catálogo descriptivo que se inyecta en el prompt del sistema del enrutador
DESCRIPCIONES_RUTAS: dict[str, str] = {
    "auditoria_resena": (
        "El usuario incluye el texto concreto de una reseña u opinión de restaurante para analizar su "
        "sentimiento, diagnosticar causas o proponer una respuesta/acción operativa."
    ),
    "consulta_lotes": (
        "El usuario pregunta por lotes CSV/Excel procesados, alertas operativas por sucursal, "
        "listado de lotes recientes o métricas de evaluación del modelo (F1, accuracy, matriz de confusión)."
    ),
    "aclaracion": (
        "La solicitud pertenece al dominio de restaurantes/Opiniómetro pero está incompleta o ambigua "
        "(ej. dice 'analiza esta reseña' sin incluir el texto, o pide revisar un lote sin dar contexto)."
    ),
    "fuera_de_alcance": (
        "La solicitud no tiene relación con reseñas de restaurantes, sucursales gastronómicas, "
        "lotes ni métricas del Opiniómetro (ej. matemáticas, programación general, historia, recetas, clima)."
    ),
}

SISTEMA_ENRUTADOR = """Eres el enrutador del sistema Opiniómetro de Restaurantes.
Tu única función es clasificar la solicitud del usuario en una de las rutas disponibles.
NO respondas la consulta; solo devuelve el objeto JSON estructurado.

Rutas disponibles:
{catalogo}

Reglas estrictas:
1. Elige `auditoria_resena` SOLO si el mensaje contiene efectivamente una reseña u opinión de cliente que analizar.
2. Si el usuario pide analizar/clasificar una reseña pero NO adjunta el texto de la reseña (ej. "analiza esta reseña", "clasifica por favor"), elige `aclaracion` e indica en `dato_faltante` qué falta.
3. Si el usuario pregunta por alertas por sede, lotes recientes, `batch_id` o métricas del modelo, elige `consulta_lotes`.
4. Si el tema es completamente ajeno a restaurantes, reseñas de clientes o Opiniómetro, elige `fuera_de_alcance` con confianza alta (>= 0.85).
5. `confianza`: número entre 0.0 y 1.0. Usa < 0.60 si el mensaje es demasiado vago.
"""


class Ruta(BaseModel):
    """Decisión estructurada del enrutador."""

    especialista: NombreRuta  # Flujo elegido entre las 4 opciones válidas
    confianza: float = Field(ge=0.0, le=1.0, description="Seguridad entre 0 y 1.")
    motivo: str = Field(description="Justificación breve de la ruta elegida.")
    dato_faltante: Optional[str] = Field(
        default=None,
        description="Si la ruta es 'aclaracion', indica qué información específica falta.",
    )


class Enrutador:
    """Clasificador de intenciones con umbral de seguridad en código."""

    def __init__(self, cliente: Any, umbral: float = 0.60) -> None:
        self.cliente = cliente
        self.umbral = umbral  # Umbral mínimo determinista para aceptar una ruta sin pedir aclaración
        # Construye la lista legible de rutas y la inserta en la plantilla del sistema
        catalogo = "\n".join(f"- {nombre}: {desc}" for nombre, desc in DESCRIPCIONES_RUTAS.items())
        self.sistema = SISTEMA_ENRUTADOR.format(catalogo=catalogo)

    def clasificar(self, mensaje: str) -> Ruta:
        """Invoca al modelo rápido pidiendo una salida JSON validada contra el esquema Ruta."""
        return self.cliente.estructurado(
            Ruta,
            f"Solicitud del usuario:\n{mensaje}",
            sistema=self.sistema,
            modelo=self.cliente.config.modelo_rapido,
        )

    def es_confiable(self, ruta: Ruta) -> bool:
        """Regla determinista en código: exige alcanzar el umbral mínimo de confianza."""
        return ruta.confianza >= self.umbral
