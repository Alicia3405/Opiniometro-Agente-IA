import { useState } from "react";
import AnalizadorResenas from "./components/AnalizadorResenas.jsx";
import AnalizadorLotes from "./components/AnalizadorLotes.jsx";
import MetricasModelos from "./components/MetricasModelos.jsx";
import AgenteRestaurantes from "./components/AgenteRestaurantes.jsx";

const PESTANAS = [
  { id: "analizar", etiqueta: "Analizar reseña" },
  { id: "lotes", etiqueta: "Importar Excel / CSV" },
  { id: "metricas", etiqueta: "Métricas de modelos" },
  { id: "agente", etiqueta: "Agente IA" },
];

export default function App() {
  const [pestaña, setPestaña] = useState("analizar");

  return (
    <div className="min-h-screen">
      <header className="border-b border-stone-200/80 bg-white/80 backdrop-blur sticky top-0 z-10">
        <div className="mx-auto flex max-w-5xl flex-col gap-4 px-4 py-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold tracking-[0.18em] text-orange-700 uppercase">
              Opiniómetro
            </p>
            <h1 className="mt-1 text-2xl font-semibold text-stone-900">
              Análisis de sentimiento en reseñas
            </h1>
            <p className="mt-1 text-sm text-stone-500">
              Clasificación positivo / negativo con FastAPI, Machine Learning y Agente IA.
            </p>
          </div>
          <nav className="flex flex-wrap gap-1 rounded-2xl sm:rounded-full border border-stone-200 bg-stone-50 p-1">
            {PESTANAS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setPestaña(item.id)}
                className={`rounded-full px-4 py-2 text-sm font-medium transition ${pestaña === item.id
                    ? "bg-orange-700 text-white shadow-sm"
                    : "text-stone-600 hover:text-stone-900"
                  }`}
              >
                {item.etiqueta}
              </button>
            ))}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8">
        {pestaña === "analizar" && <AnalizadorResenas />}
        {pestaña === "lotes" && <AnalizadorLotes />}
        {pestaña === "metricas" && <MetricasModelos />}
        {pestaña === "agente" && <AgenteRestaurantes />}
      </main>
    </div>
  );
}
