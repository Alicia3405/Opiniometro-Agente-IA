import { useEffect, useState } from "react";
import AnalizadorResenas from "./components/AnalizadorResenas.jsx";
import AnalizadorLotes from "./components/AnalizadorLotes.jsx";
import MetricasModelos from "./components/MetricasModelos.jsx";
import AgenteRestaurantes from "./components/AgenteRestaurantes.jsx";
import { obtenerEstadoSalud } from "./services/api.js";

const PESTANAS = [
  {
    id: "analizar",
    etiqueta: "Analizador en Vivo",
    tituloBarra: "Analizador de Reseñas en Tiempo Real",
    icono: (
      <svg className="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
      </svg>
    ),
  },
  {
    id: "lotes",
    etiqueta: "Importar Excel / CSV",
    tituloBarra: "Procesamiento por Lotes y Alertas",
    icono: (
      <svg className="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
      </svg>
    ),
  },
  {
    id: "agente",
    etiqueta: "Copiloto IA (Agente)",
    tituloBarra: "Copiloto Operativo IA (Router · Tool Use · HITL)",
    icono: (
      <svg className="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" />
      </svg>
    ),
  },
  {
    id: "metricas",
    etiqueta: "Métricas y Modelos",
    tituloBarra: "Evaluación y Comparativa de Modelos",
    icono: (
      <svg className="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 12l3-3 3 3 4-4M8 21l4-4 4 4M3 4h18M4 4h16v12a1 1 0 01-1 1H5a1 1 0 01-1-1V4z" />
      </svg>
    ),
  },
];

export default function App() {
  const [pestaña, setPestaña] = useState("analizar");
  const [menuMovil, setMenuMovil] = useState(false);
  const [salud, setSalud] = useState({ estado: "checking", modelo_cargado: null });
  const [borradorParaAgente, setBorradorParaAgente] = useState(null);

  useEffect(() => {
    let activo = true;
    obtenerEstadoSalud()
      .then((data) => {
        if (activo) setSalud(data);
      })
      .catch(() => {
        if (activo) setSalud({ estado: "offline", modelo_cargado: false });
      });
    return () => {
      activo = false;
    };
  }, []);

  const pestañaActual = PESTANAS.find((p) => p.id === pestaña) || PESTANAS[0];

  const abrirEnCopiloto = (mensajeInicial) => {
    setBorradorParaAgente({ texto: mensajeInicial, id: Date.now() });
    setPestaña("agente");
    setMenuMovil(false);
  };

  const fechaHoy = new Date().toLocaleDateString("es-BO", {
    day: "numeric",
    month: "short",
  });

  return (
    <div className="min-h-screen bg-[#f5f3ec] text-[#1b241e] lg:flex">
      {/* Sidebar Izquierdo (Bosque oscuro) */}
      <aside className="bg-[#102319] text-[#d9e4dd] lg:fixed lg:inset-y-0 lg:left-0 lg:flex lg:w-60 lg:flex-col lg:justify-between shadow-xl z-20">
        <div>
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#e4c173]/30 bg-[#183325] text-[#e4c173]">
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4" />
                </svg>
              </div>
              <div>
                <p className="text-sm font-bold tracking-wider text-[#e4c173] uppercase">
                  Opiniómetro
                </p>
                <p className="text-[10px] text-[#94aa9d]">Inteligencia Operativa para Restaurantes</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMenuMovil(!menuMovil)}
              className="rounded-lg border border-white/15 p-1.5 text-[#d9e4dd] lg:hidden"
              aria-label="Abrir menú"
            >
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>
          </div>

          <nav className={`${menuMovil ? "block" : "hidden"} space-y-1 px-3 py-4 lg:block`}>
            {PESTANAS.map((item) => {
              const activo = pestaña === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setPestaña(item.id);
                    setMenuMovil(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[13px] font-medium transition ${
                    activo
                      ? "bg-[#c84b17] text-white shadow-md shadow-black/25"
                      : "text-[#c8d6cd] hover:bg-white/10 hover:text-white"
                  }`}
                >
                  {item.icono}
                  <span className="truncate">{item.etiqueta}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Pie del sidebar */}
        <div className="hidden border-t border-white/10 px-4 py-3.5 lg:block">
          <div className="flex items-center justify-between rounded-xl bg-white/5 px-3 py-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#e4c173]/40 bg-[#183325] text-[11px] font-bold text-[#e4c173]">
                KD
              </div>
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-white">Gerente General</p>
                <p className="truncate text-[10px] text-[#94aa9d]">Supervisión Operativa</p>
              </div>
            </div>
            <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400" title="Sesión activa" />
          </div>
        </div>
      </aside>

      {/* Contenedor derecho principal */}
      <div className="flex min-h-screen flex-1 flex-col lg:pl-60">
        {/* Barra superior de contexto */}
        <header className="sticky top-0 z-10 border-b border-[#e5dfd2] bg-[#faf8f3]/95 backdrop-blur">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <div>
              <h1 className="text-base font-bold text-[#1b241e] sm:text-lg">
                {pestañaActual.tituloBarra}
              </h1>
              <p className="text-[11px] text-[#6b726c]">Dashboard Operativo · Opiniómetro</p>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#e5dfd2] bg-white px-3 py-1 font-medium text-[#4a544e]">
                <svg className="h-3.5 w-3.5 text-[#6b726c]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
                Hoy, {fechaHoy}
              </span>

              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-medium ${
                  salud.estado === "ok"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : salud.estado === "degraded"
                    ? "border-amber-200 bg-amber-50 text-amber-800"
                    : salud.estado === "offline"
                    ? "border-rose-200 bg-rose-50 text-rose-800"
                    : "border-stone-200 bg-white text-stone-600"
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    salud.estado === "ok"
                      ? "bg-emerald-500"
                      : salud.estado === "degraded"
                      ? "bg-amber-500"
                      : salud.estado === "offline"
                      ? "bg-rose-500"
                      : "bg-stone-400"
                  }`}
                />
                {salud.estado === "ok"
                  ? "FastAPI + ML Real Activo"
                  : salud.estado === "degraded"
                  ? "FastAPI (Modo Respaldo)"
                  : salud.estado === "offline"
                  ? "API desconectada"
                  : "Verificando API..."}
              </span>

              <span className="hidden items-center gap-2 rounded-full border border-[#e5dfd2] bg-white px-2.5 py-1 text-xs font-medium text-[#1b241e] sm:inline-flex">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#e5dfd2] text-[10px] font-bold text-[#14281d]">
                  KD
                </span>
                Gerente General
              </span>
            </div>
          </div>
        </header>

        {/* Área de contenido amplia para soportar el diseño de 3 columnas */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-5 sm:px-6">
          {pestaña === "analizar" && <AnalizadorResenas onAuditarConAgente={abrirEnCopiloto} />}
          {pestaña === "lotes" && <AnalizadorLotes onConsultarLoteEnAgente={abrirEnCopiloto} />}
          {pestaña === "agente" && <AgenteRestaurantes borradorInicial={borradorParaAgente} />}
          {pestaña === "metricas" && <MetricasModelos />}
        </main>
      </div>
    </div>
  );
}
