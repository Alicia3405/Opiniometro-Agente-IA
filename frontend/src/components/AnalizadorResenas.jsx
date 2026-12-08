import { useState } from "react";
import { predecirSentimiento } from "../services/api.js";
import { normalizarResultado } from "../services/resultadoAnalisis.js";
import ResultadoSentimiento from "./ResultadoSentimiento.jsx";
import NlpPasoAPaso from "./NlpPasoAPaso.jsx";

const EJEMPLOS = [
  {
    tipo: "positiva",
    etiqueta: "Excelente",
    texto: "La atención fue maravillosa, la pasta al dente perfecta y el postre sublime. Volveremos sin dudarlo.",
  },
  {
    tipo: "negativa",
    etiqueta: "Queja Servicio",
    texto: "Pésima experiencia. Tardaron más de 45 minutos en traer los platos y la carne estaba completamente fría y dura.",
  },
  {
    tipo: "desafio",
    etiqueta: "Crítica / Negación",
    texto: "No estuvo nada rico el almuerzo y la atención fue lenta.",
  },
];

const SUCURSALES = ["General", "Centro", "Norte", "Sur"];

export default function AnalizadorResenas({ onAuditarConAgente }) {
  const [texto, setTexto] = useState("");
  const [sucursal, setSucursal] = useState("Norte");
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState(null);
  const [resultado, setResultado] = useState(null);

  const longitudMinima = 3;
  const esValido = texto.trim().length >= longitudMinima;

  const handleAnalizar = async (e) => {
    e?.preventDefault();
    if (!esValido || cargando) return;

    setCargando(true);
    setError(null);

    try {
      const inicio = performance.now();
      const data = await predecirSentimiento(texto.trim());
      const resNormalizado = normalizarResultado(data, texto.trim(), performance.now() - inicio);
      setResultado(resNormalizado);
    } catch (err) {
      setError(err.message || "Ocurrió un error inesperado al conectar con el servidor.");
      setResultado(null);
    } finally {
      setCargando(false);
    }
  };

  const handleLimpiar = () => {
    setTexto("");
    setResultado(null);
    setError(null);
  };

  // Indicadores reales derivados del resultado actual
  const esNegativo = resultado?.clase === "negativo";
  const probDominante = resultado ? Number(resultado.confianza || 0) * 100 : null;
  const prioridadReal = !resultado
    ? "En espera"
    : esNegativo && probDominante >= 75
    ? "ALTA"
    : esNegativo
    ? "MEDIA"
    : "NORMAL";

  return (
    <div className="grid gap-5 xl:grid-cols-12 xl:items-start">
      {/* COLUMNA 1: ENTRADA DE RESEÑA EN VIVO */}
      <div className="space-y-4 xl:col-span-4">
        <section className="rounded-2xl border border-[#e5dfd2] bg-white p-5 shadow-xs">
          <div className="border-b border-stone-100 pb-3">
            <h2 className="text-sm font-extrabold uppercase tracking-wide text-[#1b241e]">
              Entrada de Reseña en Vivo
            </h2>
            <p className="mt-0.5 text-xs text-stone-500">
              Simulador de opiniones y diagnóstico instantáneo PLN
            </p>
          </div>

          {/* Ejemplos rápidos */}
          <div className="mt-4 space-y-2.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
              Ejemplos rápidos:
            </p>
            <div className="flex flex-wrap gap-1.5">
              {EJEMPLOS.map((ej, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setTexto(ej.texto);
                    setError(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#e5dfd2] bg-[#faf8f3] px-3 py-1 text-xs font-medium text-stone-700 transition hover:bg-stone-100"
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      ej.tipo === "positiva"
                        ? "bg-emerald-500"
                        : ej.tipo === "negativa"
                        ? "bg-rose-500"
                        : "bg-amber-500"
                    }`}
                  />
                  {ej.etiqueta}
                </button>
              ))}
            </div>

            {/* Selector funcional de sucursal para contexto de escalamiento */}
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <label className="inline-flex items-center gap-1.5 rounded-full border border-[#e5dfd2] bg-[#faf8f3] px-3 py-1 text-xs font-medium text-stone-700">
                <span className="text-stone-500">Sucursal:</span>
                <select
                  value={sucursal}
                  onChange={(e) => setSucursal(e.target.value)}
                  className="bg-transparent font-semibold text-[#14281d] focus:outline-none"
                >
                  {SUCURSALES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          <form onSubmit={handleAnalizar} className="mt-4 space-y-3">
            <textarea
              rows={5}
              value={texto}
              onChange={(e) => {
                setTexto(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Escribe o pega aquí la reseña de un comensal..."
              className="w-full resize-y rounded-xl border border-[#dcd5c7] bg-[#fdfcf9] p-3.5 text-sm leading-relaxed text-[#1b241e] placeholder-stone-400 focus:border-[#c84b17] focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#c84b17]"
              disabled={cargando}
            />
            <div className="flex items-center justify-between text-[11px] text-stone-500">
              <span>{texto.length} caracteres · Mínimo 3 caracteres</span>
            </div>

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                <p className="font-semibold">Validación de entrada:</p>
                <p className="mt-0.5">{error}</p>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="submit"
                disabled={cargando || !esValido}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#c84b17] px-4 py-2.5 text-xs font-bold uppercase tracking-wide text-white shadow-sm transition hover:bg-[#a63a0e] active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                </svg>
                {cargando ? "Analizando..." : "Analizar Sentimiento"}
              </button>

              {(texto || resultado) && (
                <button
                  type="button"
                  onClick={handleLimpiar}
                  disabled={cargando}
                  className="rounded-xl border border-[#dcd5c7] bg-white px-3.5 py-2.5 text-xs font-semibold text-stone-700 transition hover:bg-stone-50"
                >
                  Limpiar campos
                </button>
              )}
            </div>
          </form>
        </section>

        {/* Subtarjeta inferior: Métricas reales de sesión/análisis */}
        <section className="rounded-2xl border border-[#e5dfd2] bg-white p-4 shadow-xs space-y-2.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#1b241e]">
            <svg className="h-4 w-4 text-[#c84b17]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
            </svg>
            Resumen Operativo de Consulta
          </div>
          <div className="grid grid-cols-2 gap-2 border-t border-stone-100 pt-2.5 text-xs">
            <div>
              <span className="text-stone-500">Prioridad:</span>{" "}
              <span
                className={`font-bold ${
                  prioridadReal === "ALTA"
                    ? "text-[#b91c1c]"
                    : prioridadReal === "MEDIA"
                    ? "text-amber-700"
                    : "text-emerald-700"
                }`}
              >
                {prioridadReal}
              </span>
            </div>
            <div>
              <span className="text-stone-500">Sucursal:</span>{" "}
              <span className="font-semibold text-[#1b241e]">{sucursal}</span>
            </div>
            <div>
              <span className="text-stone-500">Tokens leídos:</span>{" "}
              <span className="font-semibold text-[#1b241e]">
                {resultado?.preprocesamiento?.tokens?.length ?? 0}
              </span>
            </div>
            <div>
              <span className="text-stone-500">Latencia ML:</span>{" "}
              <span className="font-semibold text-[#1b241e]">
                {resultado ? `${Number(resultado.latenciaMs || 0).toFixed(1)} ms` : "—"}
              </span>
            </div>
          </div>
        </section>
      </div>

      {/* COLUMNA 2: DIAGNÓSTICO OPERATIVO EN TIEMPO REAL */}
      <div className="xl:col-span-4">
        <ResultadoSentimiento
          resultado={resultado}
          textoOriginal={texto.trim()}
          sucursal={sucursal}
          onAuditarConAgente={onAuditarConAgente}
        />
      </div>

      {/* COLUMNA 3: PIPELINE NLP PASO A PASO */}
      <div className="xl:col-span-4">
        <NlpPasoAPaso
          preprocesamiento={
            resultado
              ? {
                  ...resultado.preprocesamiento,
                  clase: resultado.clase,
                  sentimiento: resultado.sentimiento,
                }
              : null
          }
          palabrasClave={resultado?.palabras_clave || []}
        />
      </div>
    </div>
  );
}
