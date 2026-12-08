import GaugeSentimiento from "./GaugeSentimiento.jsx";

export default function ResultadoSentimiento({ resultado, textoOriginal, onAuditarConAgente }) {
  if (!resultado) return null;

  const probPositivo = Number(
    resultado.probabilidades?.positivo ??
      resultado.probabilidades?.Positivo ??
      0
  );
  const probNegativo = Number(
    resultado.probabilidades?.negativo ??
      resultado.probabilidades?.Negativo ??
      0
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
  const textoSentimiento = esPositivo ? "Positivo" : "Negativo";

  const confianza = Number(
    resultado.confianza || (esPositivo ? probPositivo : probNegativo) || 0
  );

  const latencia = resultado.latenciaMs ?? resultado.latencia_ms ?? 0;
  const palabrasClave = Array.isArray(resultado.palabras_clave) ? resultado.palabras_clave : [];

  return (
    <section
      className={`rounded-2xl border bg-white p-5 shadow-sm transition-all sm:p-6 ${
        esPositivo
          ? "border-emerald-200 border-l-4 border-l-emerald-700"
          : "border-rose-200 border-l-4 border-l-[#c84b17]"
      }`}
    >
      <div className="grid gap-5 md:grid-cols-[1fr_220px] md:items-center">
        {/* Columna izquierda: diagnóstico, metadatos y palabras clave reales */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white shadow-xs ${
                  esPositivo ? "bg-emerald-700" : "bg-[#c84b17]"
                }`}
              >
                {esPositivo ? (
                  <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M14.828 14.828a4 4 0 01-5.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                ) : (
                  <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                  </svg>
                )}
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3
                    className={`text-xl font-extrabold uppercase tracking-tight ${
                      esPositivo ? "text-emerald-900" : "text-[#9a3412]"
                    }`}
                  >
                    {textoSentimiento} · {(confianza * 100).toFixed(1)}% certeza
                  </h3>
                </div>
                <p className="text-xs text-stone-500">
                  {esPositivo ? "Experiencia Satisfactoria" : "Alerta de Cliente Insatisfecho"} ·{" "}
                  <span className="font-medium text-stone-700">
                    {resultado.modelo || "Regresión Logística (TF-IDF)"}
                  </span>
                </p>
              </div>
            </div>

            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#e5dfd2] bg-[#faf8f2] px-3 py-1 text-xs font-semibold text-stone-700">
              <svg className="h-3.5 w-3.5 text-[#c84b17]" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M11.3 1.046A1 1 0 0112 2v5h4a1 1 0 01.82 1.573l-7 10A1 1 0 018 18v-5H4a1 1 0 01-.82-1.573l7-10a1 1 0 011.12-.38z" clipRule="evenodd" />
              </svg>
              {Number(latencia).toFixed(0)} ms
            </span>
          </div>

          {/* Aspectos / palabras clave reales detectadas */}
          {palabrasClave.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
                Términos clave detectados (TF-IDF × Coeficientes)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {palabrasClave.map((pk, idx) => {
                  const pos = pk.polaridad === "positivo" || Number(pk.peso) >= 0;
                  return (
                    <span
                      key={idx}
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                        pos
                          ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                          : "border-rose-200 bg-rose-50 text-rose-800"
                      }`}
                    >
                      <span className="font-mono font-semibold">{pk.palabra}</span>
                      <span className="text-[10px] opacity-80">
                        ({Number(pk.peso) >= 0 ? `+${Number(pk.peso).toFixed(2)}` : Number(pk.peso).toFixed(2)})
                      </span>
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          {/* Acceso directo al Copiloto IA */}
          {onAuditarConAgente && textoOriginal && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => onAuditarConAgente(`Analiza esta reseña del restaurante: ${textoOriginal}`)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#14281d]/20 bg-[#f7f4ec] px-3.5 py-2 text-xs font-semibold text-[#14281d] transition hover:bg-[#14281d] hover:text-white"
              >
                <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" />
                </svg>
                <span>{esPositivo ? "Generar respuesta en Copiloto IA" : "Gestionar queja en Copiloto IA (HITL)"}</span>
              </button>
            </div>
          )}
        </div>

        {/* Columna derecha: Gauge semicircular */}
        <GaugeSentimiento
          esPositivo={esPositivo}
          probPositivo={probPositivo}
          probNegativo={probNegativo}
        />
      </div>
    </section>
  );
}
