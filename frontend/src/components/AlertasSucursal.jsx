import { useState } from "react";

export default function AlertasSucursal({ alertasData }) {
  const [filtroAlerta, setFiltroAlerta] = useState("TODOS");

  if (!alertasData || !alertasData.alertas || alertasData.alertas.length === 0) {
    return null;
  }

  const { total_sucursales, sucursales_en_alerta, alertas } = alertasData;

  const alertasFiltradas = alertas.filter((a) => {
    if (filtroAlerta === "EN_ALERTA") {
      return a.nivel_alerta === "CRITICO" || a.nivel_alerta === "ATENCION";
    }
    if (filtroAlerta === "CRITICO") return a.nivel_alerta === "CRITICO";
    if (filtroAlerta === "ATENCION") return a.nivel_alerta === "ATENCION";
    if (filtroAlerta === "NORMAL") return a.nivel_alerta === "NORMAL";
    return true;
  });

  const getEstilosNivel = (nivel) => {
    switch (nivel) {
      case "CRITICO":
        return {
          badge: "bg-rose-100 text-rose-800 border-rose-300",
          cardBorder: "border-rose-300 bg-rose-50/20",
          barra: "bg-rose-600",
          icono: (
            <svg className="h-4 w-4 text-rose-700" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          ),
        };
      case "ATENCION":
        return {
          badge: "bg-amber-100 text-amber-800 border-amber-300",
          cardBorder: "border-amber-300 bg-amber-50/20",
          barra: "bg-amber-600",
          icono: (
            <svg className="h-4 w-4 text-amber-700" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          ),
        };
      default:
        return {
          badge: "bg-emerald-100 text-emerald-800 border-emerald-300",
          cardBorder: "border-stone-200 bg-white",
          barra: "bg-emerald-600",
          icono: (
            <svg className="h-4 w-4 text-emerald-700" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          ),
        };
    }
  };

  return (
    <section className="rounded-2xl border border-[#e5dfd2] bg-white p-5 shadow-xs space-y-4">
      {/* Encabezado compacto con filtros integrados */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between border-b border-stone-100 pb-3.5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-bold text-[#1b241e]">
              Monitoreo por Sede — Diagnóstico de Alertas Operativas
            </h3>
            <span className="inline-flex items-center rounded-full border border-[#e5dfd2] bg-[#faf8f3] px-2.5 py-0.5 text-[11px] font-medium text-stone-600">
              {total_sucursales} {total_sucursales === 1 ? "sucursal" : "sucursales"}
            </span>
          </div>
          <p className="text-xs text-stone-500 mt-0.5">
            Normal (&lt;15%), Atención (15-25%), Crítico (&gt;25% de quejas).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {sucursales_en_alerta > 0 ? (
            <div className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 border border-rose-200 px-3 py-1 text-xs font-semibold text-rose-800">
              <span className="h-2 w-2 rounded-full bg-rose-600" />
              <span>{sucursales_en_alerta} sede(s) requieren atención</span>
            </div>
          ) : (
            <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-semibold text-emerald-800">
              <span>Todas operando normal</span>
            </div>
          )}

          <button
            type="button"
            onClick={() => setFiltroAlerta("TODOS")}
            className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
              filtroAlerta === "TODOS"
                ? "bg-[#102319] text-white"
                : "bg-[#faf8f3] text-stone-600 border border-[#e5dfd2] hover:bg-stone-100"
            }`}
          >
            Todas ({alertas.length})
          </button>
          {sucursales_en_alerta > 0 && (
            <button
              type="button"
              onClick={() => setFiltroAlerta("EN_ALERTA")}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                filtroAlerta === "EN_ALERTA"
                  ? "bg-rose-700 text-white"
                  : "bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100"
              }`}
            >
              En Alerta ({sucursales_en_alerta})
            </button>
          )}
          <button
            type="button"
            onClick={() => setFiltroAlerta("NORMAL")}
            className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
              filtroAlerta === "NORMAL"
                ? "bg-emerald-700 text-white"
                : "bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100"
            }`}
          >
            Normales ({alertas.filter((a) => a.nivel_alerta === "NORMAL").length})
          </button>
        </div>
      </div>

      {/* Grid denso y responsivo de tarjetas por sucursal */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {alertasFiltradas.map((alerta) => {
          const estilos = getEstilosNivel(alerta.nivel_alerta);
          return (
            <div
              key={alerta.sucursal}
              className={`rounded-xl border p-3.5 transition-all shadow-xs flex flex-col justify-between ${estilos.cardBorder}`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <p className="font-bold text-[#1b241e] truncate text-sm" title={alerta.sucursal}>
                    {alerta.sucursal}
                  </p>
                  <span
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${estilos.badge}`}
                  >
                    {estilos.icono}
                    {alerta.nivel_alerta}
                  </span>
                </div>

                <div className="mt-2.5 flex items-baseline justify-between gap-2 text-xs">
                  <span className="font-bold text-[#1b241e]">
                    {alerta.porcentaje_insatisfaccion.toFixed(1)}%{" "}
                    <span className="font-normal text-stone-500">Insatisfacción</span>
                  </span>
                  <span className="text-[11px] font-medium text-stone-500 whitespace-nowrap">
                    {alerta.positivas} pos / {alerta.negativas} quejas
                  </span>
                </div>

                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-stone-200/80">
                  <div
                    className={`h-full ${estilos.barra} rounded-full`}
                    style={{ width: `${Math.min(alerta.porcentaje_insatisfaccion, 100)}%` }}
                  />
                </div>

                {alerta.palabras_criticas && alerta.palabras_criticas.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1">
                    {alerta.palabras_criticas.map((palabra, idx) => (
                      <span
                        key={idx}
                        className="rounded border border-[#e5dfd2] bg-white px-1.5 py-0.5 text-[10px] font-medium text-stone-700"
                      >
                        "{palabra}"
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <p className="mt-2.5 pt-2 border-t border-stone-200/60 text-[11px] text-stone-600 line-clamp-2">
                {alerta.mensaje}
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
}

