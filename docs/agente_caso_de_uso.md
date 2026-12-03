# Agente de IA – Asistente de respuesta a reseñas

## Caso de uso
El dueño o encargado de un restaurante escribe una reseña de un cliente en la
aplicación web. El agente decide qué hacer: analizarla con el modelo del
primer parcial, responder una pregunta sobre el sistema, pedir información
que falta o rechazar una solicitud fuera de alcance.

## Entrada
Un mensaje de texto del usuario. Puede contener una reseña en español.

## Resultado verificable
- Sentimiento (positivo o negativo) y certeza, tomados del modelo real
  (Regresión Logística, servicio `/api/v1/predict`).
- Una respuesta sugerida para el cliente, redactada por el modelo de lenguaje.
- Un registro (log) con la ruta elegida, las herramientas ejecutadas, sus
  resultados y los errores.

## Rutas del agente
| Intención | Qué hace |
|---|---|
| Analizar reseña | Llama a la herramienta de predicción y redacta una respuesta sugerida |
| Pregunta sobre el sistema | Llama a la herramienta de métricas y responde |
| Solicitud incompleta | Pide la reseña que falta |
| Fuera de alcance | Rechaza con un mensaje claro |

## Herramientas del agente
1. `clasificar_resena`: usa el servicio de predicción existente.
2. `consultar_metricas`: usa el servicio de métricas existente.

## Patrones de diseño agéntico
| Patrón | Dónde interviene |
|---|---|
| 7. Router y especialistas | Un primer paso identifica la intención y dirige a la ruta correcta |
| 1. Tool use | El modelo de lenguaje solicita las herramientas con argumentos definidos y usa sus resultados |
| 9. Human in the loop | El agente pausa antes de guardar la respuesta; el usuario aprueba, edita o rechaza |

## Límites y registro
- Se valida la entrada (no vacía, largo máximo).
- Máximo de llamadas a herramientas por solicitud.
- Cada solicitud queda registrada para poder repetir la demostración.

## Pruebas previstas
1. Reseña válida: usa el modelo del primer parcial.
2. Pregunta sobre métricas: activa otra ruta.
3. Solicitud sin reseña: el agente pide información.
4. Pedido fuera de alcance (por ejemplo, una receta): el agente rechaza.
5. Servicio de predicción apagado: mensaje claro al usuario.