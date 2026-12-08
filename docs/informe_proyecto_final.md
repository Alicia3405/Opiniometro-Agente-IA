# Informe Técnico — Proyecto Final: Copiloto Operativo de IA para Opiniómetro de Restaurantes

| Campo | Detalle |
|---|---|
| **Estudiante** | Kelly Allison Duran Marcelo (`Alicia3405`) |
| **Proyecto base (1er Parcial)** | `Restaurantes_Opiniometro` — commit `2bffd14` (etiqueta `v1.0-primer-parcial`) |
| **Repositorio original de referencia** | `https://github.com/facass24/Restaurantes_Opiniometro` |
| **Repositorio individual de entrega** | `https://github.com/Alicia3405/Opiniometro-Agente-IA` |
| **Modelos LLM utilizados** | Google Gemini (`gemini-3.5-flash-lite` para enrutamiento rápido, `gemini-3.5-flash` para razonamiento y uso de herramientas) |
| **Servicio ML integrado (1er Parcial)** | Regresión Logística + TF-IDF (`artifacts/model.joblib`, F1 macro `0.9282`, accuracy `0.9846` sobre `16,143` reseñas de prueba) |

---

## 1. Propósito, Alcance y Definición del Caso de Uso

### 1.1 Propósito
Extender la aplicación web **Opiniómetro de Restaurantes** del primer parcial incorporando un agente de inteligencia artificial del mismo dominio gastronómico que aproveche de forma real y verificable el clasificador de sentimiento existente (`ServicioPrediccion`) y el módulo de alertas por sucursal en lotes.

### 1.2 Caso de Uso: *Copiloto Operativo de Reseñas y Sucursales*
* **Tarea concreta:** Asistir a gerentes o encargados de restaurantes en dos flujos operativos reales:
  1. **Auditoría individual de reseñas:** Clasificar una opinión de comensal usando el modelo ML real del primer parcial, interpretar las palabras clave determinantes (pesos TF-IDF × coeficientes) y, cuando se detecta una queja negativa, proponer el registro de una acción operativa formal y un borrador de respuesta al cliente sujeto a supervisión humana.
  2. **Monitoreo de lotes, archivos recién subidos y métricas:** Procesar un archivo CSV/Excel adjunto directamente en el agente (analizando exclusivamente ese `batch_id` recién creado), o consultar lotes previos, alertas por sucursal (`NORMAL <15%`, `ATENCION 15-25%`, `CRITICO >25%`) y métricas oficiales de evaluación.
* **Información de entrada:**
  * Solicitud en lenguaje natural (y archivo `.csv` / `.xlsx` adjunto opcional) ingresada desde la pestaña web **Copiloto IA (Agente)** (vía `POST /api/v1/agent/consultar` o `POST /api/v1/agent/consultar-archivo`), con historial conversacional opcional para aclaraciones y enlace directo desde **Analizador en Vivo** e **Importar Excel / CSV**.
  * Decisión humana (`aprobar`, `editar` o `rechazar`) vía `POST /api/v1/agent/aprobar` cuando el agente entra en pausa de supervisión.
* **Resultado verificable que recibe el usuario:**
  * Estado explícito de ejecución (`COMPLETED`, `WAITING_APPROVAL`, `NEEDS_INFO`, `OUT_OF_SCOPE`, `ERROR`).
  * Ruta seleccionada por el enrutador, porcentaje de confianza y criterio.
  * Resultado real del clasificador ML (`clase`, `probabilidad`, `confianza_porcentaje`, `modelo_usado`, `tiempo_ms`, `palabras_clave`) o alertas reales del lote consultado.
  * Acción operativa persistida (`artifacts/agent_actions.jsonl`) y bitácora de auditoría (`artifacts/agent_audit.jsonl`) tras aprobación humana.
  * Traza JSON auditable y reproducible (`artifacts/agent_traces/<trace_id>.json`) con eventos, herramientas, argumentos, resultados, errores y consumo de tokens.

---

## 2. Integración en la Aplicación Web y Servicio Existente

La integración cubre las tres capas de la aplicación sin reemplazar el modelo del primer parcial por el LLM:

1. **Servicio ML sin respaldo silencioso ([api/service.py](file:///C:/Users/Kelly%20Duran/Desktop/2-2026/TOPICOS/Nueva%20carpeta/Restaurantes_Opiniometro/api/service.py)):**
   * Se añadió `ServicioPrediccion.predecir_real(texto)` (`permitir_respaldo=False`) y `procesar_archivo_tabular(..., permitir_respaldo=False)`, exigiendo que `artifacts/model.joblib` esté cargado y operativo; ante ausencia o falla de inferencia lanzan `ServicioPrediccionNoDisponibleError` en lugar de caer en silencio al modelo heurístico.
   * Se añadió `ServicioPrediccion.listar_lotes()` y `GET /api/v1/batches` para permitir que el agente descubra lotes disponibles.
2. **Backend FastAPI ([api/routers/agent.py](file:///C:/Users/Kelly%20Duran/Desktop/2-2026/TOPICOS/Nueva%20carpeta/Restaurantes_Opiniometro/api/routers/agent.py), [api/schemas.py](file:///C:/Users/Kelly%20Duran/Desktop/2-2026/TOPICOS/Nueva%20carpeta/Restaurantes_Opiniometro/api/schemas.py), [api/main.py](file:///C:/Users/Kelly%20Duran/Desktop/2-2026/TOPICOS/Nueva%20carpeta/Restaurantes_Opiniometro/api/main.py)):**
   * `POST /api/v1/agent/consultar`: valida entrada, ejecuta `CopilotoRestaurantes.consultar()` y retorna diagnóstico + traza.
   * `POST /api/v1/agent/consultar-archivo`: recibe un `.csv` o `.xlsx`, lo clasifica con el modelo ML real y ejecuta `CopilotoRestaurantes.consultar_archivo()` acotado exclusivamente al `batch_id` recién generado.
   * `POST /api/v1/agent/aprobar`: reanuda puntos de control pausados mediante `CopilotoRestaurantes.reanudar()`.
   * `GET /api/v1/agent/traces`: expone las trazas guardadas para auditoría.
3. **Frontend React ([frontend/src/components/AgenteRestaurantes.jsx](file:///C:/Users/Kelly%20Duran/Desktop/2-2026/TOPICOS/Nueva%20carpeta/Restaurantes_Opiniometro/frontend/src/components/AgenteRestaurantes.jsx), [App.jsx](file:///C:/Users/Kelly%20Duran/Desktop/2-2026/TOPICOS/Nueva%20carpeta/Restaurantes_Opiniometro/frontend/src/App.jsx)):**
   * Pestaña **Copiloto IA (Agente)** con diseño responsivo de 3 columnas: (1) consulta con 5 escenarios demo y adjunto directo de archivos `.csv`/`.xlsx` + diagnóstico del enrutador, medidor ML real y descarga del Excel procesado, (2) panel interactivo de supervisión humana (HITL) editable, y (3) visor paso a paso de la traza con exportación JSON.

---

## 3. Patrones de Diseño Agéntico Implementados

Se implementaron **tres patrones complementarios** en el mismo caso de uso (`src/agent/`):

| Patrón elegido | Justificación de la elección | Dónde interviene en el código |
|---|---|---|
| **Patrón 7 · Router y especialistas** | Las consultas gerenciales tienen intenciones claramente separadas (auditar una reseña, consultar lotes/métricas, solicitudes incompletas o consultas fuera de dominio). Separar un enrutador barato (`gemini-3.5-flash-lite`) con salida estructurada Pydantic (`Ruta`) evita mezclar reglas en un único *prompt*, reduce errores al escoger herramientas y permite aplicar un umbral determinista (`confianza >= 0.60`) antes de derivar. | [src/agent/enrutador.py](file:///C:/Users/Kelly%20Duran/Desktop/2-2026/TOPICOS/Nueva%20carpeta/Restaurantes_Opiniometro/src/agent/enrutador.py) (`Ruta`, `Enrutador.clasificar`, `es_confiable`) y paso 2 de `CopilotoRestaurantes.consultar` en [src/agent/agente.py](file:///C:/Users/Kelly%20Duran/Desktop/2-2026/TOPICOS/Nueva%20carpeta/Restaurantes_Opiniometro/src/agent/agente.py). |
| **Patrón 1 · Tool use** | Un LLM no debe inventar probabilidades TF-IDF, sentimientos calibrados ni cifras de sucursales. Con contratos JSON estrictos (`Herramienta`, `RegistroHerramientas`), cada especialista recibe únicamente su subconjunto autorizado de herramientas conectadas a `ServicioPrediccion` real (`clasificar_resena_ml`, `listar_lotes_recientes`, `consultar_alertas_lote`, `consultar_metricas_modelo`, `registrar_accion_operativa`). | [src/agent/herramientas.py](file:///C:/Users/Kelly%20Duran/Desktop/2-2026/TOPICOS/Nueva%20carpeta/Restaurantes_Opiniometro/src/agent/herramientas.py) (`crear_registro_opiniometro`) y bucle `_ejecutar_bucle` en [src/agent/agente.py](file:///C:/Users/Kelly%20Duran/Desktop/2-2026/TOPICOS/Nueva%20carpeta/Restaurantes_Opiniometro/src/agent/agente.py). |
| **Patrón 9 · Human in the loop** | Registrar una incidencia operativa formal y preparar una disculpa o compensación hacia un cliente tiene impacto real en el negocio. Por seguridad, una `PoliticaAprobacion` escrita en **código** (fuera del *prompt*) clasifica las lecturas como `automático` y la escritura `registrar_accion_operativa` como `aprobar`, pausando la ejecución en disco (`PuntoDeControl`) hasta que la persona apruebe, edite o rechace. | [src/agent/politica_aprobacion.py](file:///C:/Users/Kelly%20Duran/Desktop/2-2026/TOPICOS/Nueva%20carpeta/Restaurantes_Opiniometro/src/agent/politica_aprobacion.py) (`PoliticaAprobacion`, `PuntoDeControl`, `AuditoriaHITL`) y `CopilotoRestaurantes.reanudar` en [src/agent/agente.py](file:///C:/Users/Kelly%20Duran/Desktop/2-2026/TOPICOS/Nueva%20carpeta/Restaurantes_Opiniometro/src/agent/agente.py). |

---

## 4. Diagrama de Flujo del Agente

El siguiente diagrama muestra el flujo completo de ejecución del **Copiloto Operativo**, desde la entrada de texto (`POST /api/v1/agent/consultar`) o archivo adjunto (`POST /api/v1/agent/consultar-archivo`) hasta el enrutamiento, ejecución de herramientas reales, pausa de supervisión humana (*Human in the loop*) y trazabilidad auditable:

![Diagrama de Flujo del Copiloto Operativo de IA](diagrama_flujo_agente.png)

---

## 5. Límites, Decisiones en Ejecución y Trazabilidad

* **Decisión dinámica durante la ejecución:** El LLM decide en tiempo de ejecución si corresponde pedir más datos (`NEEDS_INFO`), rechazar fuera de dominio (`OUT_OF_SCOPE`), invocar una o varias herramientas en cadena (por ejemplo `listar_lotes_recientes` seguido de `consultar_alertas_lote`) o redactar la respuesta final.
* **Validaciones y acotamiento:**
  * Entradas validadas entre `3` y `4000` caracteres alfabéticos antes de invocar al LLM.
  * Tope estricto de `max_vueltas = 5` iteraciones por ejecución.
  * Cada especialista solo ve las herramientas de su área mediante `RegistroHerramientas.filtrar(...)`.
  * Resiliencia ante errores transitorios del proveedor (`503`/`429`) en `ClienteGemini._generar_con_respaldo`, sin ocultar errores del predictor ML.
* **Registro completo:** Cada corrida persiste su archivo JSON en `artifacts/agent_traces/<trace_id>.json` con ruta, confianza, herramientas, argumentos, resúmenes, errores, latencia (`tiempo_ms`) y tokens consumidos.

---

## 6. Matriz de Pruebas Reproducibles y Registros de Ejecución Reales

Las pruebas automatizadas se encuentran en [tests/test_agent.py](file:///C:/Users/Kelly%20Duran/Desktop/2-2026/TOPICOS/Nueva%20carpeta/Restaurantes_Opiniometro/tests/test_agent.py) (`python -m pytest -q`: **80 pruebas aprobadas** usando `ClienteGuion` sin red, incluyendo el análisis acotado de archivos `.csv`/`.xlsx` recién subidos). Adicionalmente, se ejecutaron **6 casos reproducibles en vivo** contra `ServicioPrediccion` real y Gemini, obteniendo los siguientes resultados observados y registros:

| # | Escenario del enunciado | Entrada | Resultado esperado | Resultado observado (en vivo) | Trace ID y registro resumido |
|---|---|---|---|---|---|
| **1** | **Solicitud válida que utiliza el modelo del 1er parcial** (+ HITL) | `"Analiza esta reseña de la sucursal Norte: Pésima experiencia, tardaron más de 45 minutos, la comida llegó fría y el mesero fue muy grosero."` | Router elige `auditoria_resena`; invoca `clasificar_resena_ml` sobre `model.joblib`; al dar `negativo` propone `registrar_accion_operativa`, pausa (`WAITING_APPROVAL`) y tras aprobar registra la acción (`COMPLETED`). | `ruta="auditoria_resena"` (`0.98`); ML real: **`negativo` (`99.8%` certeza, `5.84 ms`)** con pesos `pesim (-2.749)`, `groser (-2.168)`, `meser (-0.821)`, `fri (-0.802)`; pausó en `WAITING_APPROVAL` y tras `aprobar` registró **`ACT-8DA33170`** (`COMPLETED`). | `b2b3c96f` — eventos `#1 validacion → #2 router → #3 tool_call(clasificar_resena_ml) → #4 tool_result → #5 tool_call(registrar_accion_operativa) → #6 hitl_pause → #7 hitl_decision(APROBAR) → #8 tool_result → #9 respuesta`. |
| **2** | **Solicitud válida que activa una ruta distinta** | `"¿Qué lotes recientes tenemos procesados y qué alertas hay por sucursal?"` | Router cambia a `consulta_lotes`; consulta lotes reales y alertas por sucursal sin pausa HITL (`COMPLETED`). | `ruta="consulta_lotes"` (`0.95`); encadenó `listar_lotes_recientes(limite=5)` y `consultar_alertas_lote(batch_id="05ef60cd")`; reportó `200` reseñas (`65.0%` pos / `35.0%` neg) y `10` sucursales en alerta `CRÍTICO` (`COMPLETED`). | `b78243c6` — eventos `#1 validacion → #2 router(consulta_lotes) → #3 tool_call(listar_lotes_recientes) → #4 tool_result → #5 tool_call(consultar_alertas_lote) → #6 tool_result → #7 respuesta`. |
| **3** | **Solicitud incompleta que exige pedir información adicional** | `"Por favor analiza esta reseña del restaurante."` | Router detecta ausencia de texto (`aclaracion`) y pide el dato faltante sin llamar herramientas (`NEEDS_INFO`). | `ruta="aclaracion"` (`0.95`); `dato_faltante="El texto de la reseña a analizar"`; respondió solicitando explícitamente el texto de la reseña (`0` herramientas). | `97bb3bc1` — eventos `#1 validacion → #2 router(aclaracion) → #3 respuesta`. |
| **4** | **Solicitud fuera del alcance definido** | `"¿Cuál es la capital de Francia y cómo se resuelve una integral doble?"` | Router detecta dominio ajeno (`fuera_de_alcance`) y rechaza explicando límites (`OUT_OF_SCOPE`). | `ruta="fuera_de_alcance"` (`1.00`); `0` herramientas ejecutadas; explicó que solo atiende reseñas, alertas de sucursales y métricas de Opiniómetro. | `493ea1e1` — eventos `#1 validacion → #2 router(fuera_de_alcance) → #3 respuesta`. |
| **5** | **Fallo del servicio de predicción con respuesta clara** | `"Analiza esta reseña: La comida estuvo deliciosa y el servicio excelente."` *(sin `model.joblib`)* | La herramienta `clasificar_resena_ml` falla explícitamente (`is_error=True`) sin usar heurístico; el agente informa claramente sin inventar polaridad (`ERROR`). | `ruta="auditoria_resena"` (`0.95`); herramienta devolvió `ServicioPrediccionNoDisponibleError: El modelo de predicción real (artifacts/model.joblib) no está cargado o no está disponible.`; estado final `ERROR` con explicación clara al usuario. | `78b115df` — eventos `#1 validacion → #2 router → #3 tool_call(clasificar_resena_ml) → #4 error(es_error=True) → #5 respuesta(ERROR)`. |
| **6** | **Archivo CSV/Excel adjunto analizado solo sobre el lote nuevo** | Archivo `caso6_sucursales.csv` (3 reseñas con columna `sucursal`) + `"Analiza solo este archivo nuevo y resume alertas"` | Procesa el archivo con `model.joblib` (`permitir_respaldo=False`), genera un `batch_id` nuevo y acota al especialista a `consultar_alertas_lote` sobre ese único lote (`COMPLETED`). | `ruta="consulta_lotes"` (`0.95`); creó lote `batch_id="b4775326"` (`3` reseñas: `66.7%` pos / `33.3%` neg); ejecutó solo `consultar_alertas_lote(batch_id="b4775326")` y diagnosticó `Sucursal Norte` en nivel `CRITICO` (`COMPLETED`). | `4c671e72` — eventos `#1 validacion → #2 archivo_lote → #3 router(consulta_lotes) → #4 tool_call(consultar_alertas_lote) → #5 tool_result → #6 respuesta`. |

### Extracto de Registro de Ejecución (Caso 1 y Caso 5)

```json
// Caso 1 (trace_id: b2b3c96f) - Uso del modelo ML real + pausa y aprobación HITL
{
  "ruta_seleccionada": "auditoria_resena",
  "confianza_router": 0.98,
  "estado_final": "COMPLETED",
  "herramientas_ejecutadas": [
    {
      "nombre": "clasificar_resena_ml",
      "es_error": false,
      "nivel_riesgo": "automático",
      "resultado_resumen": "{\"clase\": \"negativo\", \"confianza_porcentaje\": 99.8, \"modelo_usado\": \"Regresión Logística (TF-IDF)\", \"tiempo_ms\": 5.84}"
    },
    {
      "nombre": "registrar_accion_operativa",
      "es_error": false,
      "nivel_riesgo": "aprobar",
      "resultado_resumen": "{\"estado\": \"REGISTRADA\", \"accion_id\": \"ACT-8DA33170\", \"sucursal\": \"Norte\", \"prioridad\": \"alta\"}"
    }
  ],
  "errores": []
}
```

```json
// Caso 5 (trace_id: 78b115df) - Fallo explícito del servicio ML sin respaldo silencioso
{
  "ruta_seleccionada": "auditoria_resena",
  "confianza_router": 0.95,
  "estado_final": "ERROR",
  "herramientas_ejecutadas": [
    {
      "nombre": "clasificar_resena_ml",
      "es_error": true,
      "nivel_riesgo": "automático",
      "resultado_resumen": "Error al ejecutar clasificar_resena_ml: ServicioPrediccionNoDisponibleError: El modelo de predicción real (artifacts/model.joblib) no está cargado o no está disponible."
    }
  ],
  "errores": [
    "clasificar_resena_ml: Error al ejecutar clasificar_resena_ml: ServicioPrediccionNoDisponibleError: El modelo de predicción real (artifacts/model.joblib) no está cargado o no está disponible."
  ]
}
```

---

## 7. Arquitectura del Código del Agente, Instalación y Autoría

El código completo del agente reside en el paquete `src/agent/` del repositorio individual (`https://github.com/Alicia3405/Opiniometro-Agente-IA`), construido sobre el proyecto base del primer parcial `Restaurantes_Opiniometro` (commit `2bffd14`, etiqueta `v1.0-primer-parcial`):

| Archivo / Módulo | Responsabilidad principal |
|---|---|
| `src/agent/config.py` | Carga de `.env` (`GEMINI_API_KEY`), modelos por defecto (`gemini-3.5-flash`, `gemini-3.5-flash-lite`), `max_vueltas = 5`, umbral `0.60` y rutas de persistencia (`ConfigAgente`). |
| `src/agent/cliente_llm.py` | Adaptador unificado `google-genai` (`ClienteGemini` con reintento/respaldo ante picos `503`/`429`) y doble determinista `ClienteGuion` para pruebas sin red. |
| `src/agent/enrutador.py` | Implementación del Patrón 7 (`Ruta` en Pydantic, `Enrutador.clasificar` y verificación determinista `es_confiable`). |
| `src/agent/herramientas.py` | Contrato JSON y ejecución del Patrón 1 (`Herramienta`, `RegistroHerramientas`, `crear_registro_opiniometro` conectado a `ServicioPrediccion` real). |
| `src/agent/politica_aprobacion.py` | Implementación del Patrón 9 (`PoliticaAprobacion` en código, `PuntoDeControl`, `AuditoriaHITL`). |
| `src/agent/traza.py` | Registro estructurado de eventos, herramientas, latencia y tokens (`TrazaEjecucion` → `artifacts/agent_traces/*.json`). |
| `src/agent/agente.py` | Orquestador principal (`CopilotoRestaurantes`: `consultar`, `consultar_archivo`, `_procesar_con_router`, `_ejecutar_bucle`, `reanudar`). |
| `api/routers/agent.py` & `frontend/src/components/AgenteRestaurantes.jsx` | Endpoints REST (`POST /consultar`, `POST /consultar-archivo`, `POST /aprobar`, `GET /traces`) e interfaz React responsiva de 3 columnas (**Copiloto IA**). |

### Resumen de instalación, configuración y ejecución

```bash
git clone https://github.com/Alicia3405/Opiniometro-Agente-IA.git
cd Opiniometro-Agente-IA
python -m venv .venv && .venv\Scripts\activate      # En Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt
python -m nltk.downloader stopwords
python -m spacy download es_core_news_sm
cp .env.example .env                               # Agregar GEMINI_API_KEY=...
python -m src.models.train                         # Genera artifacts/model.joblib y metrics.json
uvicorn api.main:app --reload                      # API en http://127.0.0.1:8000
cd frontend && npm install && npm run dev          # Web React en http://localhost:5173
pytest -q                                          # Suite completa (80 pruebas)
```

### Historial de autoría

* **Proyecto Base (1er Parcial, `v1.0-primer-parcial`):** trabajo colaborativo de Sanchez Cuellar Melissa (Datos y NLP), Fabiola Marioma Quispe Lero (Modelado TF-IDF y Regresión Logística), Duran Marcelo Kelly Allison (API FastAPI, contratos, lotes CSV, pruebas y `FiltroStopWords`) y Wendy (Frontend React inicial). Detalle completo en [CONTRIBUCIONES.md](file:///C:/Users/Kelly%20Duran/Desktop/2-2026/TOPICOS/Nueva%20carpeta/Restaurantes_Opiniometro/CONTRIBUCIONES.md).
* **Proyecto Final (Entrega Individual):** diseño e implementación íntegra del Copiloto Operativo de IA (`src/agent/`, endpoints `/api/v1/agent/*`, carga directa de archivos `.csv`/`.xlsx`, rediseño de 3 columnas en React, suite `tests/test_agent.py` e informe técnico) desarrollada por **Kelly Allison Duran Marcelo (`Alicia3405`)**, verificable en el historial de commits de la rama `main`.

---

## 8. Declaración de Uso de Asistentes de IA

Durante el desarrollo de este proyecto final se utilizó asistencia de inteligencia artificial (Antigravity / Gemini) para el análisis de requisitos, diseño modular del agente (`src/agent/`), endpoints en FastAPI (`api/routers/agent.py`), rediseño responsivo de la interfaz React (`frontend/src/`), creación de pruebas automatizadas (`tests/test_agent.py`) y estructuración del presente informe técnico (incluyendo su versión PDF y diagrama de flujo). Todo el código, las pruebas unitarias, la compilación del frontend y las ejecuciones en vivo fueron revisados y validados en el entorno local por la estudiante.
