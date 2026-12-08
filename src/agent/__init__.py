"""Módulo del Agente de IA para Opiniómetro de Restaurantes.

Implementa el Copiloto Operativo de Reseñas y Sucursales combinando:
- Patrón 7: Router y especialistas (enrutamiento estructurado con umbral de confianza).
- Patrón 1: Tool use (invocación acotada del modelo ML real y datos de lotes).
- Patrón 9: Human in the loop (política de riesgo en código, pausa con checkpoint y auditoría).
"""

from src.agent.agente import CopilotoRestaurantes, ResultadoAgente

__all__ = ["CopilotoRestaurantes", "ResultadoAgente"]
