# Opiniómetro de Restaurantes

Clasificación de sentimiento (positivo / negativo) de reseñas de restaurantes en español,
con Naive Bayes y Regresión Logística sobre TF-IDF. Proyecto integrador de Tópicos y
Programación Avanzada.

**Resultado:** Regresión Logística con F1 macro 0,93 en el conjunto de prueba (la línea base,
que siempre dice "positivo", saca 0,48). Detalle en `docs/resultados_experimentos.md`.

## Requisitos

- Python 3.10 o superior (probado con Python 3.10.11)
- Node.js 18+ y npm (para el frontend React/Vite)
- Conexión a internet la primera vez (descarga del dataset, de NLTK y de spaCy)

## Instalación desde cero

> **Versión base del proyecto:** Construido sobre el proyecto del primer parcial `Restaurantes_Opiniometro` (commit `2bffd14`, etiqueta `v1.0-primer-parcial`).

```bash
git clone https://github.com/Alicia3405/Opiniometro-Agente-IA.git
cd Opiniometro-Agente-IA

python -m venv .venv
source .venv/bin/activate          # En Windows: .venv\Scripts\activate

pip install -r requirements.txt
python -m nltk.downloader stopwords
python -m spacy download es_core_news_sm
```

## Entrenar el modelo (un solo comando)

```bash
python -m src.models.train
```

Descarga y prepara el dataset Rest-Mex si falta, entrena el modelo de `params.yaml`, guarda el
pipeline completo en `artifacts/model.joblib`, evalúa en el conjunto de prueba y exporta
`artifacts/metrics.json`, que lee la API. Tarda unos minutos la primera vez (preprocesa unas
80 mil reseñas); las siguientes veces usa una caché.

Opciones:

```bash
python -m src.models.train --sin-evaluar          # solo entrena y guarda el modelo
python -m src.models.train --repetir-evaluacion   # vuelve a usar el conjunto de prueba (con motivo)
```

El conjunto de prueba se usa una sola vez: si ya se evaluó con la misma configuración, el
comando reutiliza los resultados guardados.

## Levantar la API

```bash
uvicorn api.main:app --reload
```

Documentación interactiva: http://127.0.0.1:8000/docs

| Endpoint | Para qué sirve |
|---|---|
| `POST /api/v1/predict` | Clase, probabilidad y preprocesamiento paso a paso de una reseña |
| `POST /api/v1/predict/csv` | Predicción de un archivo CSV con varias reseñas |
| `POST /api/v1/predict/csv/export` | Descarga del CSV con la clase y la probabilidad agregadas |
| `POST /api/v1/predict/file` | Análisis tabular (.csv / .xlsx) con alertas por sucursal y lotes en segundo plano |
| `GET /api/v1/batches` | Listado de lotes procesados recientes |
| `GET /api/v1/batches/{batch_id}` | Estado y resultados de un lote |
| `GET /api/v1/batches/{batch_id}/alerts` | Diagnóstico de alertas operativas por sucursal |
| `GET /api/v1/batches/{batch_id}/download` | Descarga del archivo Excel procesado |
| `GET /api/v1/metrics` | Métricas del modelo en producción |
| `GET /api/v1/metrics/compare` | Comparación con Naive Bayes y la línea base |
| `GET /api/v1/health` | Estado del servicio y del modelo |
| `POST /api/v1/agent/consultar` | Consulta al Copiloto IA (Router + Tool Use + Human in the loop) |
| `POST /api/v1/agent/consultar-archivo` | Sube un `.csv`/`.xlsx` al Copiloto IA para procesar y analizar solo ese lote |
| `POST /api/v1/agent/aprobar` | Aprobar, editar o rechazar una acción pausada por el agente |
| `GET /api/v1/agent/traces` | Listado de trazas auditables de ejecución del agente |

Si `artifacts/model.joblib` no existe, la API usa un modelo heurístico de respaldo en `/predict` y
`/health` lo indica (`tipo_modelo`). En cambio, el agente (`predecir_real` y `consultar_archivo`)
**exige el modelo real** y reporta explícitamente el fallo si no está disponible.

## Configuración del Agente de IA

Copia `.env.example` como `.env` en la raíz del proyecto y coloca tu clave de Google Gemini:

```bash
cp .env.example .env
# Edita .env y agrega GEMINI_API_KEY=tu_clave
```

Documentación técnica, diagrama de flujo y matriz de pruebas del agente: `docs/informe_proyecto_final.md`, versión PDF en `docs/informe_proyecto_final.pdf` y diagrama en `docs/diagrama_flujo_agente.png`.

## Frontend

```bash
cd frontend
npm install
npm run dev
```

La interfaz web queda disponible en `http://localhost:5173` (con proxy `/api` hacia `http://127.0.0.1:8000`).

## Pruebas

```bash
pytest -q
```

## Estructura

- `api/`: backend FastAPI (rutas, esquemas Pydantic y servicio de predicción).
- `src/nlp/`: pipeline de NLP (normalización, tokenización, stop words que conservan negaciones, stemming y lematización).
- `src/data/`: preparación del dataset.
- `src/models/`: entrenamiento, validación cruzada, evaluación y análisis de errores.
- `src/agent/`: Copiloto Operativo de IA (Router, Tool Use, Human in the Loop y trazas).
- `frontend/`: interfaz web.
- `data/`: datos (el CSV crudo no se sube; ver `data/README.md`).
- `notebooks/`: análisis exploratorio y normalización.
- `artifacts/`: modelo y métricas generados por el entrenamiento (no se suben a git).
- `docs/`: informes y resultados de los experimentos.
- `tests/`: pruebas automatizadas.
- `params.yaml`: parámetros de todo el experimento (semilla, TF-IDF, modelo final).

## Reproducibilidad

El preprocesamiento de texto viaja dentro del pipeline guardado (`preprocess → tfidf → model`):
el entrenamiento y la API usan exactamente el mismo código. La semilla es 42 y las versiones de
las librerías están fijadas en `requirements.txt`.

## Autoría

Ver `CONTRIBUCIONES.md`. Uso de asistentes de IA declarado en `docs/informe_proyecto_final.md` (y en `docs/informe_modelado.md` para el primer parcial).