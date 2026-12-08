import GaugeSentimiento from "./GaugeSentimiento.jsx";

export default function ResultadoSentimiento({
  resultado,
  textoOriginal,
  sucursal = "General",
  onAuditarConAgente,
}) {
  if (!resultado) {
    return (
      <section className="rounded-2xl border border-[#e5dfd2] bg-white p-5 shadow-xs space-y-4">
        <div className="border-b border-stone-100 pb-3">
          <h2 className="text-sm font-extrabold uppercase tracking-wide text-[#1b241e]">
            Diagnóstico Operativo en Tiempo Real
          </h2>
          <p className="mt-0.5 text-xs text-stone-500">
            Veredicto probabilístico y términos clave del clasificador ML
          </p>
        </div>

        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#dcd5c7] bg-[#faf8f3] px-5 py-12 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white border border-[#e5dfd2] text-[#14281d]">
            <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
            </svg>
          </div>
          <p className="mt-3 text-sm font-semibold text-[#1b241e]">Esperando reseña para evaluar</p>
          <p className="mt-1 text-xs text-stone-500">
            Selecciona un ejemplo rápido o escribe una opinión en la columna izquierda y presiona{" "}
            <strong>Analizar Sentimiento</strong>.
          </p>
        </div>
      </section>
    );
  }

  const probPositivo = Number(
    resultado.probabilidades?.positivo ?? resultado.probabilidades?.Positivo ?? 0
  );
  const probNegativo = Number(
    resultado.probabilidades?.negativo ?? resultado.probabilidades?.Negativo ?? 0
  );

  const rawSentimiento = (
    resultado.sentimiento ||
    resultado.prediccion ||
    resultado.polaridad ||
    resultado.clase ||
    (probPositivo >= probNegativo ? "Positivo" : "Negativo")
  )
    .toString()
    .toLowerCase();

  const esPositivo = rawSentimiento.includes("pos") || rawSentimiento === "1" || probPositivo >= 0.5;
  const textoSentimiento = esPositivo ? "POSITIVO" : "NEGATIVO";
  const confianza = Number(resultado.confianza || (esPositivo ? probPositivo : probNegativo) || 0);
  const latencia = resultado.latenciaMs ?? resultado.latencia_ms ?? 0;
  const palabrasClave = Array.isArray(resultado.palabras_clave) ? resultado.palabras_clave : [];

  return (
    <section className="rounded-2xl border border-[#e5dfd2] bg-white p-5 shadow-xs space-y-4">
      <div className="border-b border-stone-100 pb-3">
        <h2 className="text-sm font-extrabold uppercase tracking-wide text-[#1b241e]">
          Diagnóstico Operativo en Tiempo Real
        </h2>
      </div>

      {/* Cabecera roja / verde de alto contraste */}
      <div
        className={`flex items-center justify-between gap-3 rounded-xl px-4 py-3 text-white shadow-xs ${
          esPositivo ? "bg-emerald-700" : "bg-[#c8341c]"
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/15">
            {esPositivo ? (
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            ) : (
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
            )}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-extrabold tracking-tight truncate">
              {textoSentimiento} · {(confianza * 100).toFixed(1)}% CERTEZA
            </p>
            <p className="text-[11px] text-white/85 truncate">
              {esPositivo ? "Cliente Satisfecho" : "Alerta de Cliente Insatisfecho"} ·{" "}
              {resultado.modelo || "Regresión Logística"}
            </p>
          </div>
        </div>
        <span className="shrink-0 rounded-full bg-black/20 px-2.5 py-0.5 text-[11px] font-semibold">
          {Number(latencia).toFixed(0)} ms
        </span>
      </div>

      {/* Medidor semicircular centrado */}
      <GaugeSentimiento
        esPositivo={esPositivo}
        probPositivo={probPositivo}
        probNegativo={probNegativo}
      />

      {/* Términos clave detectados */}
      {palabrasClave.length > 0 && (
        <div className="space-y-2 border-t border-stone-100 pt-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
            Términos clave detectados (TF-IDF)
          </p>
          <div className="flex flex-wrap gap-1.5">
            {palabrasClave.map((pk, idx) => {
              const pos = pk.polaridad === "positivo" || Number(pk.peso) >= 0;
              return (
                <span
                  key={idx}
                  className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold ${
                    pos
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                      : "border-rose-200 bg-rose-50 text-rose-900"
                  }`}
                >
                  {pk.palabra} ({Number(pk.peso) >= 0 ? `+${Number(pk.peso).toFixed(2)}` : Number(pk.peso).toFixed(2)})
                </span>
              );
            })}
          </div>
        </div>
      )}

      {/* Acciones operativas recomendadas -> Puente directo al Copiloto IA */}
      <div className="space-y-2.5 border-t border-stone-100 pt-3">
        <p className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
          Acciones operativas recomendadas
        </p>

        <div
          className={`rounded-xl border px-3 py-2 text-xs font-medium ${
            esPositivo
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          {esPositivo
            ? `Experiencia positiva en sucursal ${sucursal}: apta para agradecimiento.`
            : `Alerta en sucursal ${sucursal}: requiere seguimiento con supervisión humana.`}
        </div>

        {onAuditarConAgente && textoOriginal && (
          <button
            type="button"
            onClick={() =>
              onAuditarConAgente(
                `Analiza esta reseña de la sucursal ${sucursal}: ${textoOriginal}`
              )
            }
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#c84b17] px-4 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-[#a63a0e]"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
            {esPositivo
              ? "Generar agradecimiento en Copiloto IA"
              : "Gestionar queja en Copiloto IA (HITL)"}
          </button>
        )}
      </div>
    </section>
  );
}
