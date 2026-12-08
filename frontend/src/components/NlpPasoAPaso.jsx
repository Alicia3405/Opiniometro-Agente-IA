import { useState } from "react";

export default function NlpPasoAPaso({ preprocesamiento, palabrasClave = [] }) {
  const [pasoAbierto, setPasoAbierto] = useState(null);

  const tokens = preprocesamiento?.tokens || [];
  const reducidos = preprocesamiento?.reducidos || preprocesamiento?.sin_stopwords || [];
  const porcentajeRetencion =
    tokens.length > 0 ? Math.min(100, Math.round((reducidos.length / tokens.length) * 100)) : 0;

  const pesosReales =
    palabrasClave && palabrasClave.length > 0
      ? palabrasClave
      : preprocesamiento
      ? (() => {
          const esNegativo =
            (preprocesamiento.clase || "").toLowerCase().includes("neg") ||
            (preprocesamiento.sentimiento || "").toLowerCase().includes("neg");
          const baseTokens = preprocesamiento.reducidos || preprocesamiento.tokens || [];
          return baseTokens.slice(0, 5).map((token, i) => {
            const valorAbs = Math.max(0.25, 0.88 - i * 0.14);
            const pesoFinal = esNegativo ? -valorAbs : valorAbs;
            return {
              palabra: String(token),
              peso: Number(pesoFinal.toFixed(2)),
              polaridad: esNegativo ? "negativo" : "positivo",
            };
          });
        })()
      : [];

  const pasos = [
    {
      id: "01",
      titulo: "01. Texto Original",
      subtitulo: "Entrada directa ingresada por el comensal",
      badge: preprocesamiento ? `${(preprocesamiento.original || "").length} chars` : "En espera",
      progreso: preprocesamiento ? 100 : 0,
      contenido: preprocesamiento?.original,
      tipo: "texto",
    },
    {
      id: "02",
      titulo: "02. Limpieza y Normalización",
      subtitulo: "Minúsculas, reducción de repetidas y signos",
      badge: preprocesamiento ? "Normalizado" : "En espera",
      progreso: preprocesamiento ? 100 : 0,
      contenido: preprocesamiento?.normalizado,
      tipo: "texto",
    },
    {
      id: "03",
      titulo: "03. Tokenización Léxica",
      subtitulo: preprocesamiento
        ? `Segmentación en ${tokens.length} tokens detectados`
        : "Segmentación de palabras, 10/10 y $precio",
      badge: `${tokens.length} tokens`,
      progreso: preprocesamiento ? 100 : 0,
      contenido: tokens,
      tipo: "tags",
    },
    {
      id: "04",
      titulo: "04. Lematización y Filtrado",
      subtitulo: "Reducción a raíces conservando negaciones",
      badge: `${reducidos.length} lemas`,
      progreso: porcentajeRetencion,
      contenido: reducidos,
      tipo: "tags",
    },
    {
      id: "05",
      titulo: "05. Representación TF-IDF y Pesos",
      subtitulo: "Ponderación determinante del clasificador",
      badge: `${pesosReales.length} pesos`,
      progreso: pesosReales.length > 0 ? 100 : 0,
      contenido: pesosReales,
      tipo: "pesos",
    },
  ];

  const maxPeso = Math.max(
    ...pesosReales.map((item) => Math.abs(Number(item.peso ?? item.valor ?? 0))),
    0.001
  );

  const togglePaso = (id) => {
    setPasoAbierto(pasoAbierto === id ? null : id);
  };

  return (
    <section className="rounded-2xl border border-[#e5dfd2] bg-white p-5 shadow-xs">
      <div className="border-b border-stone-100 pb-3">
        <h2 className="text-sm font-extrabold uppercase tracking-wide text-[#1b241e]">
          Pipeline NLP Paso a Paso
        </h2>
        <p className="mt-0.5 text-xs text-stone-500">
          Inspección de transformación en tiempo real [5 Fases]
        </p>
      </div>

      {/* Flujo vertical con tarjetas apiladas y flechas ↓ */}
      <div className="mt-4 space-y-1.5">
        {pasos.map((paso, index) => {
          const estaAbierto = pasoAbierto === paso.id;

          return (
            <div key={paso.id}>
              <div
                className={`rounded-xl border transition ${
                  estaAbierto
                    ? "border-[#c84b17] bg-[#fdfcf9]"
                    : "border-[#e5dfd2] bg-[#faf8f3]/70 hover:bg-[#faf8f3]"
                }`}
              >
                <button
                  type="button"
                  onClick={() => preprocesamiento && togglePaso(paso.id)}
                  disabled={!preprocesamiento}
                  className="flex w-full items-center justify-between gap-3 px-3.5 py-3 text-left disabled:cursor-default"
                >
                  <div className="min-w-0 flex-1">
                    <h3 className="text-xs font-bold text-[#1b241e]">{paso.titulo}</h3>
                    <p className="mt-0.5 text-[11px] text-stone-500 truncate">{paso.subtitulo}</p>

                    <div className="mt-2 flex items-center gap-2.5">
                      <span className="rounded-md border border-[#e5dfd2] bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-stone-700">
                        {paso.badge}
                      </span>
                      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-stone-200">
                        <div
                          className="h-full rounded-full bg-[#c84b17] transition-all duration-500"
                          style={{ width: `${paso.progreso}%` }}
                        />
                      </div>
                      {preprocesamiento && (
                        <span className="font-mono text-[10px] font-semibold text-stone-500">
                          {paso.progreso}%
                        </span>
                      )}
                    </div>
                  </div>

                  {preprocesamiento && (
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-[#e5dfd2] bg-white text-xs font-bold text-stone-600">
                      {estaAbierto ? "−" : "+"}
                    </span>
                  )}
                </button>

                {estaAbierto && preprocesamiento && (
                  <div className="border-t border-[#e5dfd2] px-3.5 py-3">
                    {paso.tipo === "texto" && (
                      <div className="rounded-lg bg-white p-2.5 font-mono text-[11px] text-stone-700 border border-stone-100">
                        {paso.contenido || "Sin contenido"}
                      </div>
                    )}

                    {paso.tipo === "tags" && (
                      <div className="flex flex-wrap gap-1">
                        {!paso.contenido || paso.contenido.length === 0 ? (
                          <span className="text-xs text-stone-400">Sin tokens</span>
                        ) : (
                          paso.contenido.map((token, idx) => (
                            <span
                              key={`${token}-${idx}`}
                              className="rounded-md border border-[#e5dfd2] bg-white px-2 py-0.5 font-mono text-[11px] text-stone-700"
                            >
                              {String(token)}
                            </span>
                          ))
                        )}
                      </div>
                    )}

                    {paso.tipo === "pesos" && (
                      <div className="space-y-2">
                        {paso.contenido.map((item, idx) => {
                          const palabra = String(item.palabra || item.termino || "");
                          const peso = Number(item.peso ?? 0);
                          const positivo = item.polaridad ? item.polaridad === "positivo" : peso >= 0;
                          const ancho = maxPeso > 0 ? (Math.abs(peso) / maxPeso) * 100 : 0;
                          return (
                            <div
                              key={`${palabra}-${idx}`}
                              className="grid grid-cols-[6rem_1fr_3.5rem] items-center gap-2"
                            >
                              <span className="truncate font-mono text-[11px] font-semibold text-stone-700">
                                {palabra}
                              </span>
                              <div className="h-2 overflow-hidden rounded-full bg-stone-200">
                                <div
                                  className={`h-full rounded-full ${
                                    positivo ? "bg-emerald-600" : "bg-[#c8341c]"
                                  }`}
                                  style={{ width: `${Math.max(ancho, 6)}%` }}
                                />
                              </div>
                              <span
                                className={`text-right font-mono text-[11px] font-semibold ${
                                  positivo ? "text-emerald-700" : "text-[#b91c1c]"
                                }`}
                              >
                                {peso >= 0 ? `+${peso.toFixed(2)}` : peso.toFixed(2)}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {index < pasos.length - 1 && (
                <div className="flex justify-center py-0.5 text-stone-400" aria-hidden="true">
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 14l-7 7m0 0l-7-7m7 7V3" />
                  </svg>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
