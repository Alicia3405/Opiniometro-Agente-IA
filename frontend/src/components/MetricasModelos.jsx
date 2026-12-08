import { useEffect, useState } from "react";
import api from "../services/api.js";

const valido = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0;
const porcentaje = (v) => (valido(v) ? `${(v * 100).toFixed(2)}%` : "—");
const entero = (v) => (typeof v === "number" ? v.toLocaleString("en-US") : "—");

function matrizValida(m) {
  return (
    Array.isArray(m) &&
    m.length === 2 &&
    m.every(
      (f) =>
        Array.isArray(f) &&
        f.length === 2 &&
        f.every((v) => Number.isInteger(v) && v >= 0)
    ) &&
    m.flat().some((v) => v > 0)
  );
}

export default function MetricasModelos() {
  const [final, setFinal] = useState(null);
  const [modelos, setModelos] = useState([]);
  const [modeloSeleccionado, setModeloSeleccionado] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [errorConexion, setErrorConexion] = useState(null);

  const cargarMetricas = async () => {
    setCargando(true);
    setErrorConexion(null);

    try {
      const [resFinal, resCompare] = await Promise.allSettled([
        api.get("/api/v1/metrics"),
        api.get("/api/v1/metrics/compare"),
      ]);

      let modeloActivo = null;

      if (resFinal.status === "fulfilled") {
        const data = resFinal.value?.data;
        const lista = Array.isArray(data?.modelos) ? data.modelos : [];
        modeloActivo =
          lista.find((m) => m?.es_activo) ??
          lista.find(
            (m) =>
              m?.identificador === data?.modelo_produccion ||
              m?.nombre === data?.modelo_produccion
          ) ??
          null;
        setFinal(modeloActivo);
      } else {
        throw new Error(
          "No se pudo consultar /api/v1/metrics. Verifica que el backend esté activo en el puerto 8000."
        );
      }

      if (resCompare.status === "fulfilled") {
        const listaComp = Array.isArray(resCompare.value?.data)
          ? resCompare.value.data.filter((m) => m && typeof m === "object")
          : [];
        setModelos(listaComp);
      } else if (modeloActivo) {
        setModelos([modeloActivo]);
      }
    } catch (err) {
      setErrorConexion(
        err.message || "Error al conectar con la API de métricas del backend."
      );
      setFinal(null);
      setModelos([]);
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    cargarMetricas();
  }, []);

  const metricas = final?.metricas ?? {};
  const matriz = matrizValida(metricas.matriz_confusion)
    ? metricas.matriz_confusion
    : null;
  const total = matriz ? matriz.flat().reduce((a, b) => a + b, 0) : null;

  // Fila 0 = Negativo [TN, FP], Fila 1 = Positivo [FN, TP]
  const tn = matriz ? matriz[0][0] : null;
  const fp = matriz ? matriz[0][1] : null;
  const fn = matriz ? matriz[1][0] : null;
  const tp = matriz ? matriz[1][1] : null;

  const precisionNegativo =
    metricas.precision_negativo ??
    metricas.precision_negativa ??
    (tn !== null && fn !== null && tn + fn > 0 ? tn / (tn + fn) : null);

  const recallNegativo =
    metricas.recall_negativo ??
    metricas.recall_negativa ??
    (tn !== null && fp !== null && tn + fp > 0 ? tn / (tn + fp) : null);

  const tasaFalsosPositivos =
    fp !== null && tn !== null && fp + tn > 0 ? fp / (fp + tn) : null;
  const tasaAciertos =
    tn !== null && tp !== null && total > 0 ? (tn + tp) / total : null;
  const tasaErrores = tasaAciertos !== null ? 1 - tasaAciertos : null;

  const tarjetasKpi = [
    {
      titulo: "F1-Score Macro",
      valor: porcentaje(metricas.f1_macro),
      fraccion: metricas.f1_macro,
      tipo: "spark",
    },
    {
      titulo: "Precision Macro",
      valor: porcentaje(metricas.precision),
      fraccion: metricas.precision,
      tipo: "gauge",
    },
    {
      titulo: "Recall Macro",
      valor: porcentaje(metricas.recall),
      fraccion: metricas.recall,
      tipo: "barra",
    },
    {
      titulo: "Precisión Negativa",
      valor: porcentaje(precisionNegativo),
      fraccion: precisionNegativo,
      tipo: "barra",
    },
    {
      titulo: "Recall Negativo",
      valor: porcentaje(recallNegativo),
      fraccion: recallNegativo,
      tipo: "barra",
    },
    {
      titulo: "Muestras de Prueba",
      valor: total !== null ? entero(total) : "—",
      fraccion: null,
      tipo: "badge",
    },
  ];

  const etiquetas = [
    ["TN · Verdadero negativo", "FP · Falso positivo"],
    ["FN · Falso negativo", "TP · Verdadero positivo"],
  ];

  return (
    <section className="space-y-5" aria-busy={cargando}>
      {/* Cabecera compacta de producción */}
      <div className="flex flex-col justify-between gap-3 rounded-2xl border border-[#e5dfd2] bg-white px-5 py-4 shadow-xs sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#102319] text-[#e4c173]">
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
            </svg>
          </div>
          <div>
            <h2 className="text-sm font-extrabold uppercase tracking-wide text-[#1b241e]">
              Métricas de Modelos · Modelo en Producción
            </h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-stone-500">
              <span>{final?.nombre ? `Modelo final: ${final.nombre}` : "Datos oficiales del backend"}</span>
              {final && (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                  ⚡ Activo en Producción
                </span>
              )}
            </div>
          </div>
        </div>

        {errorConexion && (
          <button
            type="button"
            onClick={cargarMetricas}
            className="self-start rounded-xl bg-[#c84b17] px-4 py-2 text-xs font-semibold text-white hover:bg-[#a63a0e] sm:self-auto"
          >
            Reintentar conexión
          </button>
        )}
      </div>

      {cargando && (
        <div className="rounded-2xl border border-[#e5dfd2] bg-white p-8 text-center shadow-xs">
          <p className="text-sm text-stone-500">Cargando métricas oficiales desde el backend…</p>
        </div>
      )}

      {errorConexion && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-rose-900 shadow-xs">
          <h3 className="text-sm font-semibold">Error de conexión con el backend</h3>
          <p className="mt-1 text-xs text-rose-700">{errorConexion}</p>
        </div>
      )}

      {!cargando && !errorConexion && !final && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-amber-900 shadow-xs">
          <h3 className="text-sm font-semibold">Sin métricas disponibles</h3>
          <p className="mt-1 text-xs text-amber-800">
            El backend respondió pero no se encontró la información del modelo evaluado en `metrics.json`.
          </p>
        </div>
      )}

      {!cargando && !errorConexion && final && (
        <>
          {/* Tira de 6 KPIs responsiva */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
            {tarjetasKpi.map((kpi) => (
              <article
                key={kpi.titulo}
                className="flex flex-col justify-between rounded-2xl border border-[#e5dfd2] bg-white p-4 shadow-xs"
              >
                <div>
                  <h3 className="text-xs font-medium text-stone-500">{kpi.titulo}</h3>
                  <div className="mt-1.5 flex items-center justify-between gap-2">
                    <p className="text-xl font-extrabold text-[#1b241e] sm:text-2xl">{kpi.valor}</p>
                    {kpi.tipo === "gauge" && (
                      <svg viewBox="0 0 40 24" className="h-5 w-9 shrink-0" aria-hidden="true">
                        <path d="M 4 20 A 16 16 0 0 1 36 20" fill="none" stroke="#e5dfd2" strokeWidth="4" strokeLinecap="round" />
                        <path d="M 4 20 A 16 16 0 0 1 34 15" fill="none" stroke="#16a34a" strokeWidth="4" strokeLinecap="round" />
                      </svg>
                    )}
                  </div>
                </div>

                {kpi.tipo === "spark" && (
                  <svg viewBox="0 0 120 20" className="mt-3 h-4 w-full" aria-hidden="true">
                    <polyline
                      fill="none"
                      stroke="#c84b17"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points="2,17 24,14 44,15 68,9 92,11 118,3"
                    />
                  </svg>
                )}

                {(kpi.tipo === "barra" || kpi.tipo === "gauge") && (
                  <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[#efeae0]">
                    <div
                      className="h-full rounded-full bg-[#c84b17]"
                      style={{ width: `${Math.min(100, Math.max(0, (kpi.fraccion || 0) * 100))}%` }}
                    />
                  </div>
                )}

                {kpi.tipo === "badge" && (
                  <span className="mt-3 inline-flex w-fit rounded-md border border-[#e5dfd2] bg-[#faf8f3] px-2 py-0.5 text-[10px] font-semibold text-stone-600">
                    Dataset validado
                  </span>
                )}
              </article>
            ))}
          </div>

          {/* Matriz de Confusión (8/12) + Desempeño Operativo & Balance (4/12) */}
          <div className="grid gap-5 xl:grid-cols-12 xl:items-stretch">
            <article className="rounded-2xl border border-[#e5dfd2] bg-white p-5 shadow-xs xl:col-span-8">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-[#1b241e]">
                    Matriz de Confusión — Clasificación de Reseñas
                  </h3>
                  <p className="mt-0.5 text-xs text-stone-500">
                    Eje Y (filas): clase real · Eje X (columnas): clase predicha · Orden: Negativo, Positivo.
                  </p>
                </div>
              </div>

              <div className="mt-3 inline-flex flex-wrap items-center gap-3 rounded-xl border border-[#e5dfd2] bg-[#faf8f3] px-3 py-1.5 text-[11px] text-stone-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-emerald-600" />
                  Verde: Predicción correcta (TN y TP)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-amber-500" />
                  Ámbar/Terracota: Error (FP y FN)
                </span>
              </div>

              {matriz ? (
                <div className="mt-4 overflow-x-auto">
                  <div role="table" aria-label="Matriz de confusión" className="min-w-[460px] space-y-2.5">
                    <div
                      role="row"
                      className="grid grid-cols-[7.5rem_1fr_1fr] gap-2.5 text-center text-[11px] font-bold uppercase tracking-wider text-stone-500"
                    >
                      <span role="columnheader" />
                      <span role="columnheader">Predicho Negativo</span>
                      <span role="columnheader">Predicho Positivo</span>
                    </div>
                    {matriz.map((fila, i) => (
                      <div role="row" key={i} className="grid grid-cols-[7.5rem_1fr_1fr] gap-2.5">
                        <span
                          role="rowheader"
                          className="self-center text-xs font-bold uppercase tracking-wide text-stone-600"
                        >
                          Real {i === 0 ? "Negativo" : "Positivo"}
                        </span>
                        {fila.map((valor, j) => {
                          const acierto = i === j;
                          const esFp = i === 0 && j === 1;
                          return (
                            <div
                              role="cell"
                              key={j}
                              className={`rounded-xl border p-4 transition ${
                                acierto
                                  ? "border-emerald-200 bg-emerald-50/70 text-emerald-950"
                                  : esFp
                                  ? "border-rose-200 bg-rose-50/70 text-rose-950"
                                  : "border-amber-200 bg-amber-50/70 text-amber-950"
                              }`}
                            >
                              <p className="text-[11px] font-semibold opacity-80">{etiquetas[i][j]}</p>
                              <p className="my-1.5 text-2xl font-extrabold">{entero(valor)}</p>
                              <p className="text-[11px] opacity-75">
                                Real {i === 0 ? "Negativo" : "Positivo"} · Predicho {j === 0 ? "Negativo" : "Positivo"}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="mt-4 rounded-xl border border-[#e5dfd2] bg-[#faf8f3] p-4 text-center text-xs text-stone-500">
                  Matriz de confusión no provista en el archivo de métricas.
                </div>
              )}
            </article>

            {/* Panel lateral: Desempeño Operativo & Balance (calculado 100% desde los datos reales) */}
            <article className="flex flex-col justify-between rounded-2xl border border-[#e5dfd2] bg-white p-5 shadow-xs xl:col-span-4 space-y-3">
              <div>
                <h3 className="text-base font-bold text-[#1b241e]">Desempeño Operativo & Balance</h3>
                <p className="mt-0.5 text-xs text-stone-500">Indicadores derivados de la matriz de prueba</p>
              </div>

              <div className="space-y-3">
                <div className="rounded-xl border border-[#e5dfd2] bg-[#faf8f3] p-3.5">
                  <p className="text-xs font-bold text-[#1b241e]">
                    Precisión en Alertas Negativas: {porcentaje(precisionNegativo)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-stone-500">
                    Confiabilidad cuando el modelo detecta una queja real.
                  </p>
                </div>

                <div className="rounded-xl border border-[#e5dfd2] bg-[#faf8f3] p-3.5">
                  <p className="text-xs font-bold text-[#1b241e]">
                    Tasa de Falsos Positivos (Quejas omitidas): {porcentaje(tasaFalsosPositivos)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-stone-500">
                    Proporción de reseñas negativas reales clasificadas como positivas.
                  </p>
                </div>

                <div className="rounded-xl border border-[#e5dfd2] bg-[#faf8f3] p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold text-[#1b241e]">
                    <span>Aciertos ({porcentaje(tasaAciertos)}) vs Errores ({porcentaje(tasaErrores)})</span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-amber-200">
                    <div
                      className="h-full rounded-full bg-emerald-700"
                      style={{ width: `${(tasaAciertos || 0) * 100}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-stone-500">
                    {total !== null ? `${entero(tn + tp)} aciertos sobre ${entero(total)} reseñas.` : "Sin datos"}
                  </p>
                </div>
              </div>
            </article>
          </div>

          {/* Comparativa de Modelos Evaluados */}
          {modelos.length > 0 && (
            <div className="rounded-2xl border border-[#e5dfd2] bg-white shadow-xs overflow-hidden">
              <div className="border-b border-stone-100 px-5 py-4">
                <h3 className="text-base font-bold text-[#1b241e]">Comparativa de Modelos Evaluados</h3>
                <p className="text-xs text-stone-500">
                  Benchmarking histórico de algoritmos sobre el conjunto de prueba
                </p>
              </div>

              <div className="overflow-x-auto">
                <table className="min-w-[640px] w-full text-left text-sm">
                  <thead className="bg-[#faf8f3] text-[11px] font-bold uppercase tracking-wider text-stone-500">
                    <tr>
                      <th scope="col" className="px-5 py-3">Modelo</th>
                      <th scope="col" className="px-4 py-3">Estado</th>
                      <th scope="col" className="px-4 py-3">Accuracy</th>
                      <th scope="col" className="px-4 py-3">F1 Macro</th>
                      <th scope="col" className="px-4 py-3">Precision Macro</th>
                      <th scope="col" className="px-4 py-3">Recall Macro</th>
                      <th scope="col" className="px-5 py-3 text-right">Detalles</th>
                    </tr>
                  </thead>
                  <tbody>
                    {modelos.map((m, i) => {
                      const id = m.identificador || String(i);
                      const abierto = modeloSeleccionado === id;
                      return (
                        <tr key={id} className="border-t border-stone-100 hover:bg-[#faf8f3]/60">
                          <th scope="row" className="px-5 py-3.5 font-semibold text-[#1b241e]">
                            {m.nombre || "Modelo sin nombre"}
                          </th>
                          <td className="px-4 py-3.5">
                            {m.es_activo ? (
                              <span className="rounded-full border border-[#f5c7b2] bg-[#fff1eb] px-2.5 py-0.5 text-xs font-semibold text-[#c84b17]">
                                En producción
                              </span>
                            ) : (
                              <span className="rounded-full border border-[#e5dfd2] bg-[#faf8f3] px-2.5 py-0.5 text-xs font-medium text-stone-600">
                                {m.identificador === "baseline" ? "Baseline" : "Evaluado"}
                              </span>
                            )}
                          </td>
                          {["accuracy", "f1_macro", "precision", "recall"].map((k) => (
                            <td key={k} className="px-4 py-3.5 font-mono text-xs text-stone-800">
                              {porcentaje(m.metricas?.[k])}
                            </td>
                          ))}
                          <td className="px-5 py-3.5 text-right">
                            <button
                              type="button"
                              onClick={() => setModeloSeleccionado(abierto ? null : id)}
                              className="rounded-lg border border-[#dcd5c7] bg-white px-3 py-1 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                            >
                              {abierto ? "Ocultar" : "Ver Detalles"}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {modeloSeleccionado && (() => {
                const mod = modelos.find((m, i) => (m.identificador || String(i)) === modeloSeleccionado);
                if (!mod) return null;
                return (
                  <div className="border-t border-[#e5dfd2] bg-[#faf8f3] px-5 py-4 text-xs text-stone-700 space-y-1">
                    <p className="font-bold text-[#14281d]">{mod.nombre}</p>
                    <p>{mod.descripcion}</p>
                    <p className="font-mono text-[11px] text-stone-600">
                      Clase Negativa → Precisión: {porcentaje(mod.metricas?.precision_negativo)} · Recall:{" "}
                      {porcentaje(mod.metricas?.recall_negativo)} · F1: {porcentaje(mod.metricas?.f1_negativo)}
                    </p>
                  </div>
                );
              })()}
            </div>
          )}
        </>
      )}
    </section>
  );
}
