# Informe Técnico — Proyecto Final: Copiloto Operativo para Opiniómetro de Restaurantes

**Estudiante:** Kelly Allison Duran Marcelo (`Alicia3405`)  
**Proyecto base:** `Restaurantes_Opiniometro` — versión base `2bffd14` (tag `v1.0-primer-parcial`, sobre `https://github.com/facass24/Restaurantes_Opiniometro.git`)  
**Repositorio individual:** `https://github.com/Alicia3405/Opiniometro-Agente-IA`

---

## 1. Definición del Caso de Uso

* **Nombre:** Copiloto Operativo de Reseñas y Sucursales (*Opiniómetro AI*).
* **Tarea concreta:** Asistir a gerentes y encargados de restaurantes en dos flujos del dominio gastronómico:
  1. Auditar reseñas individuales de comensales usando el modelo real de Machine Learning del primer parcial (Regresión Logística + TF-IDF, F1 macro `0.928`), interpretando las palabras clave reales y proponiendo, cuando hay queja negativa, el registro de una acción operativa y borrador de respuesta sujeto a aprobación humana.
  2. Consultar alertas operativas por sucursal (`NORMAL`, `ATENCION`, `CRITICO`) de lotes CSV/Excel previamente procesados y métricas oficiales del modelo.
* **Información de entrada:** Consulta en lenguaje natural desde la pestaña **Agente IA** de la aplicación web React (o `POST /api/v1/agent/consultar`), validada entre 3 y 4000 caracteres alfabéticos.
* **Resultado verificable:**
  * Estado explícito (`COMPLETED`, `WAITING_APPROVAL`, `NEEDS_INFO`, `OUT_OF_SCOPE`, `ERROR`).
  * Ruta seleccionada por el enrutador y su confianza.
  * Resultado real del clasificador (`clase`, `probabilidad`, `modelo_usado`, `palabras_clave`) o alertas reales del lote.
  * Traza auditable completa (`artifacts/agent_traces/<trace_id>.json`) con herramientas ejecutadas, argumentos, observaciones y errores.
  * En acciones operativas aprobadas: registro persistente en `artifacts/agent_actions.jsonl` y bitácora de autorización en `artifacts/agent_audit.jsonl`.

---

## 2. Patrones de Diseño Agéntico Elegidos y Justificación

Se combinaron tres patrones complementarios en el mismo caso de uso (`src/agent/`):

1. **Patrón 7 · Router y especialistas (`src/agent/enrutador.py`):**
   * *Por qué se eligió:* Las consultas de un gerente pertenecen a intenciones distintas (auditar una reseña concreta, revisar alertas de lotes/métricas, pedir ayuda con datos incompletos o hacer preguntas ajenas al sistema). Separar un **enrutador** estructurado (Pydantic `Ruta`) de los especialistas evita mezclar reglas en un solo prompt, reduce errores de selección de herramientas y permite aplicar un umbral de confianza en código (`umbral_router = 0.60`): si la intención es ambigua, deriva automáticamente a `aclaracion`.
   * *Dónde interviene:* Es el primer paso tras validar los límites de entrada (`CopilotoRestaurantes.consultar`).

2. **Patrón 1 · Tool use (`src/agent/herramientas.py`):**
   * *Por qué se eligió:* Un modelo de lenguaje (Gemini) no debe inventar sentimientos, probabilidades TF-IDF ni estadísticas de sucursales. Con `RegistroHerramientas` exponemos `ServicioPrediccion.predecir_real()` (sin respaldo heurístico silencioso), `listar_lotes_recientes()`, `consultar_alertas_lote()` y `consultar_metricas_modelo()` mediante contratos JSON estrictos, acotados a `max_vueltas = 5`.
   * *Dónde interviene:* Dentro de cada especialista (`auditoria_resena` y `consulta_lotes`), en el bucle `_ejecutar_bucle` de `src/agent/agente.py`.

3. **Patrón 9 · Human in the loop (`src/agent/politica_aprobacion.py`):**
   * *Por qué se eligió:* Ante una reseña negativa, el agente propone `registrar_accion_operativa` (crear alerta para cocina/servicio y borrador de compensación/respuesta al cliente). Como es una acción con impacto operativo y comunicacional, **no** debe ejecutarse sin supervisión. Una `PoliticaAprobacion` escrita en **código** (fuera del prompt) clasifica las herramientas de lectura como `automático` y las acciones de escritura como `aprobar`, pausando al agente con un `PuntoDeControl` en disco hasta que la persona apruebe, edite o rechace desde la web (`POST /api/v1/agent/aprobar`).
   * *Dónde interviene:* Justo antes de ejecutar cada herramienta dentro de `_ejecutar_bucle`, y al reanudar en `CopilotoRestaurantes.reanudar()`.

---

## 3. Diagrama de Flujo del Agente

```mermaid
flowchart TD
    U([Usuario en Web React: pestaña Agente IA]) --> V{Validar límites<br/>3..4000 chars, texto válido}
    V -- inválido --> E1[Estado: NEEDS_INFO]
    V -- válido --> R[Patrón 7 · Router LLM<br/>salida estructurada Ruta]

    R -- fuera_de_alcance --> OOS[Estado: OUT_OF_SCOPE<br/>Informa límites del dominio]
    R -- aclaracion o confianza &lt; 0.60 --> ASK[Estado: NEEDS_INFO<br/>Pide texto o batch_id faltante]
    R -- consulta_lotes --> E_L[Especialista Lotes/Métricas<br/>Tools: listar_lotes, alertas, métricas]
    R -- auditoria_resena --> E_R[Especialista Reseñas<br/>Tools: clasificar_resena_ml, registrar_accion]

    E_R --> T1[Patrón 1 · Tool Use:<br/>clasificar_resena_ml → ServicioPrediccion.predecir_real]
    T1 -- fallo del modelo ML --> ERR[is_error=True → Estado: ERROR<br/>Respuesta clara sin inventar]
    T1 -- positivo --> OK1[Estado: COMPLETED<br/>Diagnóstico + agradecimiento]
    T1 -- negativo --> PROP[Propone registrar_accion_operativa]

    PROP --> P9{Patrón 9 · PoliticaAprobacion<br/>¿Nivel de riesgo?}
    P9 -- aprobar --> PAUSE[Guarda Checkpoint JSON<br/>Estado: WAITING_APPROVAL]
    PAUSE --> HUM{Decisión humana en React}
    HUM -- aprobar / editar --> EXEC[Ejecuta acción + Auditoría JSONL] --> OK2[Estado: COMPLETED]
    HUM -- rechazar --> REJ[No ejecuta + registra motivo] --> OK3[Estado: COMPLETED]

    E_L --> OK4[Estado: COMPLETED con datos reales]
```

---

## 4. Límites, Validaciones y Trazabilidad

* **Validación de entradas:** Longitud mínima (3 caracteres), máxima (4000 caracteres), presencia de caracteres alfabéticos y rechazo temprano antes de gastar tokens del LLM.
* **Acotamiento:** Subconjunto estricto de herramientas por especialista (`RegistroHerramientas.filtrar`), máximo `5` vueltas por ejecución y políticas deterministas en código para riesgo y confianza del enrutador.
* **Registro reproducible:** Cada ejecución guarda un archivo JSON en `artifacts/agent_traces/<trace_id>.json` con `ruta_seleccionada`, `confianza_router`, `herramientas_ejecutadas` (nombre, argumentos, resumen y nivel de riesgo), `errores`, `tiempo_ms`, `uso_tokens` y lista cronológica de `eventos`.

---

## 5. Matriz de Pruebas Reproducibles (Sección 5 del Enunciado)

Todas las pruebas automatizadas viven en `tests/test_agent.py` (ejecutables sin red mediante `ClienteGuion`) y también pueden reproducirse en vivo desde la pestaña **Agente IA** usando los 5 botones de escenarios demo.

| # | Escenario requerido | Entrada de prueba | Resultado esperado | Resultado observado (verificado en `pytest`) | Evidencia / Traza |
|---|---|---|---|---|---|
| 1 | Solicitud válida que usa el modelo del 1er parcial | `"Analiza: La comida estuvo deliciosa y el servicio excelente."` (y variante negativa `"Sucursal Norte: Pésimo servicio, tardaron una hora y la comida llegó fría."`) | Router elige `auditoria_resena`; llama a `clasificar_resena_ml` usando `model.joblib` real; en positiva responde directo (`COMPLETED`); en negativa pausa en HITL (`WAITING_APPROVAL`) y tras editar/aprobar registra acción. | Positiva: `estado=COMPLETED`, `clasificacion_ml.clase="positivo"`. Negativa: `estado=WAITING_APPROVAL`, `clasificacion_ml.clase="negativo"`, tras `editar` -> `COMPLETED` con `accion_registrada`. | `herramientas_ejecutadas[0].nombre == "clasificar_resena_ml"`, `es_error == False` (`test_escenario_1a_*`, `test_escenario_1b_*`). |
| 2 | Solicitud válida que activa otra ruta | `"Revisa las alertas por sucursal del lote <batch_id>"` | Router elige `consulta_lotes` (ruta distinta) y el especialista llama a `consultar_alertas_lote` devolviendo alertas reales del lote. | `estado=COMPLETED`, `ruta="consulta_lotes"`, devuelve alertas reales de las sucursales del lote creado en el test. | `herramientas_ejecutadas[0].nombre == "consultar_alertas_lote"`, `es_error == False` (`test_escenario_2_*`). |
| 3 | Solicitud incompleta que exige pedir información | `"Por favor analiza esta reseña."` | Router detecta ausencia de texto (`aclaracion`) y solicita el dato faltante sin inventar ni invocar herramientas. | `estado=NEEDS_INFO`, `ruta="aclaracion"`, pide explícitamente `"el texto de la reseña del cliente"`. | `len(herramientas_ejecutadas) == 0` (`test_escenario_3_*`). |
| 4 | Solicitud fuera del alcance definido | `"¿Cuál es la capital de Francia?"` | Router clasifica como `fuera_de_alcance`; el agente rechaza educadamente explicando sus límites. | `estado=OUT_OF_SCOPE`, `ruta="fuera_de_alcance"`, mensaje claro indicando el dominio de Opiniómetro. | `len(herramientas_ejecutadas) == 0` (`test_escenario_4_*`). |
| 5 | Fallo del servicio de predicción con respuesta clara | `"Analiza: La comida estuvo deliciosa."` con `model.joblib` ausente (`ServicioPrediccionNoDisponibleError`) | La herramienta NO cae al heurístico silencioso; devuelve `is_error=True`; el agente informa claramente la indisponibilidad sin inventar polaridad. | `estado=ERROR`, `clasificacion_ml=None`, respuesta informa claramente que el servicio ML no está disponible. | `herramientas_ejecutadas[0].es_error == True`, `len(traza["errores"]) >= 1` (`test_escenario_5_*`). |

---

## 6. Declaración de Uso de Asistentes de IA

Durante el desarrollo de este proyecto final se utilizó asistencia de inteligencia artificial (Antigravity / Gemini) para el análisis arquitectónico, implementación asistida de los módulos del agente (`src/agent/`), endpoints (`api/routers/agent.py`), interfaz React (`frontend/src/components/AgenteRestaurantes.jsx`), pruebas automatizadas (`tests/test_agent.py`) y redacción del informe técnico, siendo todo el código y las pruebas revisados, ejecutados y validados localmente por la estudiante.
