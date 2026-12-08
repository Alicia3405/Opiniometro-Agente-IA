import { useEffect, useRef, useState } from "react";
import {
  consultarAgente,
  consultarAgenteConArchivo,
  aprobarAccionAgente,
  descargarExcelLote,
} from "../services/api.js";
import GaugeSentimiento from "./GaugeSentimiento.jsx";

// 5 escenarios demo listos para demostrar la rúbrica en un clic
const ESCENARIOS_DEMO = [
  {
    etiqueta: "1. Queja (Modelo ML + HITL)",
    color: "bg-[#c84b17]",
    mensaje:
      "Analiza esta reseña de la sucursal Norte: Pésima experiencia, tardaron más de 45 minutos, la comida llegó fría y el mesero fue muy grosero.",
  },
  {
    etiqueta: "2. Reseña positiva (Automático)",
    color: "bg-emerald-600",
    mensaje:
      "Analiza esta reseña: Todo estuvo excelente, la comida riquísima y la atención muy rápida y amable.",
  },
  {
    etiqueta: "3. Alertas de lotes (Otra ruta)",
    color: "bg-amber-500",
    mensaje: "¿Qué lotes recientes tenemos procesados y qué alertas hay por sucursal?",
  },
  {
    etiqueta: "4. Solicitud incompleta",
    color: "bg-sky-600",
    mensaje: "Por favor analiza esta reseña del restaurante.",
  },
  {
    etiqueta: "5. Fuera de alcance",
    color: "bg-stone-500",
    mensaje: "¿Cuál es la capital de Francia y cómo se resuelve una integral doble?",
  },
];

// Mapeo visual de los 5 estados posibles que devuelve AgenteResponse
const ESTILOS_ESTADO = {
  COMPLETED: { badge: "bg-emerald-100 text-emerald-900 border-emerald-200", texto: "Completado" },
  WAITING_APPROVAL: { badge: "bg-amber-100 text-amber-900 border-amber-300", texto: "Esperando aprobación humana" },
  NEEDS_INFO: { badge: "bg-sky-100 text-sky-900 border-sky-200", texto: "Solicita más información" },
  OUT_OF_SCOPE: { badge: "bg-stone-200 text-stone-800 border-stone-300", texto: "Fuera de alcance" },
  ERROR: { badge: "bg-rose-100 text-rose-900 border-rose-200", texto: "Error / Servicio no disponible" },
};

/**
 * Interfaz de 3 columnas para el Copiloto Operativo de IA:
 * - Columna 1: entrada de texto/archivo, escenarios demo, diagnóstico del router y gauge ML real.
 * - Columna 2: panel interactivo de supervisión humana (Human-in-the-loop).
 * - Columna 3: registro auditable paso a paso (herramientas, eventos y consumo de tokens).
 */
export default function AgenteRestaurantes({ borradorInicial = null }) {
  // Estado principal de la consulta, archivo adjunto y respuesta recibida del backend
  const [mensaje, setMensaje] = useState("");
  const [archivoAdjunto, setArchivoAdjunto] = useState(null);
  const [cargando, setCargando] = useState(false);
  const [errorRed, setErrorRed] = useState(null);
  const [resultado, setResultado] = useState(null);
  const [historial, setHistorial] = useState([]);
  const [mostrarTraza, setMostrarTraza] = useState(true);
  const [trazaCopiada, setTrazaCopiada] = useState(false);
  const archivoInputRef = useRef(null);

  // Campos editables para Human-in-the-loop (cuando el agente pausa en WAITING_APPROVAL)
  const [respuestaEditada, setRespuestaEditada] = useState("");
  const [prioridadEditada, setPrioridadEditada] = useState("alta");
  const [motivoRechazo, setMotivoRechazo] = useState("");
  const [procesandoHitl, setProcesandoHitl] = useState(false);

  // Si el usuario viene desde "Analizador en Vivo" o "Importar Excel", precarga el texto sugerido
  useEffect(() => {
    if (borradorInicial?.texto) {
      setMensaje(borradorInicial.texto);
      setHistorial([]);
      setErrorRed(null);
    }
  }, [borradorInicial]);

  // Rellena los campos editables HITL con la propuesta generada por el agente
  const sincronizarCamposPropuesta = (data) => {
    if (data?.propuesta_pendiente?.argumentos) {
      setRespuestaEditada(data.propuesta_pendiente.argumentos.borrador_respuesta_cliente || "");
      setPrioridadEditada(data.propuesta_pendiente.argumentos.prioridad || "alta");
      setMotivoRechazo("");
    }
  };

  const limpiarArchivo = () => {
    setArchivoAdjunto(null);
    if (archivoInputRef.current) archivoInputRef.current.value = "";
  };

  // Valida en cliente que el archivo adjunto tenga extensión tabular soportada (.csv/.xlsx/.xls)
  const handleSeleccionarArchivo = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const nombre = file.name.toLowerCase();
    if (!nombre.endsWith(".csv") && !nombre.endsWith(".xlsx") && !nombre.endsWith(".xls")) {
      setErrorRed("Formato no soportado. Adjunta un archivo .csv o .xlsx.");
      limpiarArchivo();
      return;
    }
    setErrorRed(null);
    setArchivoAdjunto(file);
  };

  // Envía la consulta al endpoint multipart (/consultar-archivo) si hay archivo, o al endpoint JSON (/consultar)
  const handleConsultar = async (e) => {
    e?.preventDefault();
    if ((!mensaje.trim() && !archivoAdjunto) || cargando) return;
    const textoUsuario = mensaje.trim();
    setCargando(true);
    setErrorRed(null);
    setTrazaCopiada(false);
    try {
      const data = archivoAdjunto
        ? await consultarAgenteConArchivo(archivoAdjunto, textoUsuario)
        : await consultarAgente(textoUsuario, historial);
      setResultado(data);
      sincronizarCamposPropuesta(data);
      if (archivoAdjunto) {
        limpiarArchivo();
        setHistorial([]);
      } else {
        setHistorial((prev) => [
          ...prev,
          { rol: "user", texto: textoUsuario },
          { rol: "assistant", texto: data.respuesta },
        ]);
      }
      if (data.estado === "NEEDS_INFO") {
        setMensaje("");
      }
    } catch (err) {
      setErrorRed(err.message);
      setResultado(null);
    } finally {
      setCargando(false);
    }
  };

  const handleCopiarTraza = async () => {
    if (!resultado?.traza) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(resultado.traza, null, 2));
      setTrazaCopiada(true);
      setTimeout(() => setTrazaCopiada(false), 2000);
    } catch {
      // Ignorar si el navegador restringe portapapeles
    }
  };

  // Envía la decisión humana (aprobar, editar o rechazar) para reanudar el checkpoint pausado
  const handleDecisionHitl = async (decision) => {
    if (!resultado?.propuesta_pendiente?.checkpoint_id || procesandoHitl) return;
    setProcesandoHitl(true);
    setErrorRed(null);
    try {
      const data = await aprobarAccionAgente({
        checkpointId: resultado.propuesta_pendiente.checkpoint_id,
        decision,
        cambios:
          decision === "editar"
            ? {
                borrador_respuesta_cliente: respuestaEditada,
                prioridad: prioridadEditada,
              }
            : null,
        motivo: decision === "rechazar" ? motivoRechazo || "Rechazado por el gerente en pantalla" : null,
      });
      setResultado(data);
    } catch (err) {
      setErrorRed(err.message);
    } finally {
      setProcesandoHitl(false);
    }
  };

  const estiloEstado = resultado ? ESTILOS_ESTADO[resultado.estado] || ESTILOS_ESTADO.COMPLETED : null;

  // Prepara probabilidades positiva y negativa para alimentar el medidor visual (GaugeSentimiento)
  const ml = resultado?.clasificacion_ml;
  const mlEsPos = ml?.clase === "positivo";
  const mlProbDom = ml ? Number(ml.probabilidad || 0.5) : 0.5;
  const mlProbPos = ml ? (mlEsPos ? mlProbDom : 1 - mlProbDom) : 0.5;
  const mlProbNeg = ml ? (mlEsPos ? 1 - mlProbDom : mlProbDom) : 0.5;

  return (
    <div className="grid gap-5 xl:grid-cols-12 xl:items-start">
      {/* COLUMNA 1 (4/12): Consulta al Copiloto + Análisis del Enrutador & Diagnóstico ML */}
      <div className="space-y-4 xl:col-span-4">
        {/* Tarjeta superior: Consulta */}
        <section className="rounded-2xl border border-[#e5dfd2] bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-stone-100 pb-3">
            <div>
              <h2 className="text-base font-bold text-[#1b241e]">Consulta al Copiloto Operativo</h2>
              <p className="mt-0.5 text-xs text-stone-500">
                Enruta tu solicitud, consulta el modelo real del Opiniómetro o alertas de lotes, y solicita aprobación ante acciones críticas.
              </p>
            </div>
            <span className="rounded-full border border-[#e5dfd2] bg-[#faf8f3] px-2.5 py-0.5 text-[10px] font-semibold text-[#14281d]">
              Router · Tool Use · HITL
            </span>
          </div>

          <div className="mt-3.5 space-y-2">
            <p className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
              Escenarios demo:
            </p>
            <div className="flex flex-wrap gap-1.5">
              {ESCENARIOS_DEMO.map((ej, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => {
                    setMensaje(ej.mensaje);
                    setResultado(null);
                    setHistorial([]);
                    setErrorRed(null);
                    limpiarArchivo();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#e5dfd2] bg-[#faf8f3] px-2.5 py-1 text-[11px] font-medium text-stone-700 transition hover:bg-stone-100"
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${ej.color}`} />
                  {ej.etiqueta}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleConsultar} className="mt-3.5 space-y-3">
            <textarea
              rows={4}
              value={mensaje}
              onChange={(e) => setMensaje(e.target.value)}
              placeholder={
                archivoAdjunto
                  ? "Opcional: indica qué quieres analizar de este archivo (ej. sucursales críticas)..."
                  : "Escribe una reseña para auditar, consulta alertas o adjunta un CSV/Excel..."
              }
              className="w-full resize-y rounded-xl border border-[#dcd5c7] bg-[#fdfcf9] p-3 text-xs leading-relaxed text-[#1b241e] placeholder-stone-400 focus:border-[#c84b17] focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#c84b17]"
              disabled={cargando}
            />

            {/* Adjunto opcional de archivo CSV/Excel para analizar solo ese archivo */}
            <input
              ref={archivoInputRef}
              type="file"
              accept=".csv,.xlsx,.xls"
              onChange={handleSeleccionarArchivo}
              className="hidden"
              disabled={cargando}
            />
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-[#dcd5c7] bg-[#faf8f3] px-3 py-2 text-xs">
              {archivoAdjunto ? (
                <div className="flex items-center gap-2 min-w-0">
                  <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-800 uppercase">
                    {archivoAdjunto.name.split(".").pop()}
                  </span>
                  <span className="truncate font-semibold text-[#1b241e]">{archivoAdjunto.name}</span>
                  <button
                    type="button"
                    onClick={limpiarArchivo}
                    disabled={cargando}
                    className="rounded px-1.5 text-stone-500 hover:bg-stone-200 hover:text-stone-800"
                    title="Quitar archivo"
                  >
                    ✕
                  </button>
                </div>
              ) : (
                <span className="text-[11px] text-stone-500">
                  ¿Analizar un lote propio? Adjunta un archivo nuevo aquí:
                </span>
              )}
              <button
                type="button"
                onClick={() => archivoInputRef.current?.click()}
                disabled={cargando}
                className="shrink-0 rounded-lg border border-[#dcd5c7] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#14281d] hover:bg-stone-100 disabled:opacity-50"
              >
                {archivoAdjunto ? "Cambiar archivo" : "Adjuntar CSV / Excel"}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  disabled={cargando || (!mensaje.trim() && !archivoAdjunto)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#c84b17] px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-[#a63a0e] disabled:opacity-40"
                >
                  <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                  </svg>
                  {cargando ? "Ejecutando..." : archivoAdjunto ? "Analizar Archivo con Agente" : "Enviar al Agente"}
                </button>
                {(mensaje || resultado || archivoAdjunto) && (
                  <button
                    type="button"
                    onClick={() => {
                      setMensaje("");
                      setResultado(null);
                      setHistorial([]);
                      setErrorRed(null);
                      limpiarArchivo();
                    }}
                    className="rounded-xl border border-[#dcd5c7] bg-white px-3 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                  >
                    Nueva consulta
                  </button>
                )}
              </div>
              <span className="text-[11px] text-stone-400">{mensaje.length} / 4000 caracteres</span>
            </div>
          </form>
        </section>

        {errorRed && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800">
            <p className="font-bold">Error de comunicación</p>
            <p className="mt-1">{errorRed}</p>
          </div>
        )}

        {/* Tarjeta inferior: Análisis del Enrutador & Diagnóstico IA */}
        <section className="rounded-2xl border border-[#e5dfd2] bg-white p-5 shadow-xs space-y-3.5">
          <div className="border-b border-stone-100 pb-2.5">
            <h3 className="text-sm font-bold text-[#1b241e]">
              Análisis del Enrutador & Diagnóstico IA
            </h3>
          </div>

          {!resultado ? (
            <p className="text-xs text-stone-400">
              Aquí verás la ruta decidida por el Router, la respuesta del agente y el diagnóstico del modelo real del primer parcial.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={`rounded-full border px-2.5 py-0.5 font-semibold ${estiloEstado.badge}`}>
                    {estiloEstado.texto}
                  </span>
                  {resultado.ruta && (
                    <span className="rounded-full border border-[#e5dfd2] bg-[#faf8f3] px-2.5 py-0.5 font-medium text-[#14281d]">
                      Ruta: <strong>{resultado.ruta}</strong>
                      {resultado.confianza_router != null && ` (${Math.round(resultado.confianza_router * 100)}%)`}
                    </span>
                  )}
                </div>
                {resultado.traza?.tiempo_ms != null && (
                  <span className="text-stone-400 font-mono">
                    ID: {resultado.traza.trace_id} · {resultado.traza.tiempo_ms} ms
                  </span>
                )}
              </div>

              {resultado.motivo_router && (
                <div className="rounded-xl border border-[#e5dfd2] bg-[#faf8f3] px-3 py-2 text-xs text-stone-600">
                  <strong className="text-[#14281d]">Criterio del Router:</strong> {resultado.motivo_router}
                </div>
              )}

              <div className="whitespace-pre-line text-xs leading-relaxed text-[#1b241e]">
                {resultado.respuesta}
              </div>

              {/* Resumen del archivo recién subido y analizado exclusivamente por el agente */}
              {resultado.lote_adjunto && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs text-emerald-950 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-bold">Archivo analizado: {resultado.lote_adjunto.nombre_archivo}</p>
                      <p className="text-[11px] text-emerald-800">
                        Batch ID: <code className="font-mono font-bold">{resultado.lote_adjunto.batch_id}</code> ·{" "}
                        {resultado.lote_adjunto.total_filas} filas procesadas ·{" "}
                        {resultado.lote_adjunto.sucursales_en_alerta} sede(s) en alerta
                      </p>
                    </div>
                    {resultado.lote_adjunto.archivo_descargable && (
                      <button
                        type="button"
                        onClick={() =>
                          descargarExcelLote(
                            resultado.lote_adjunto.batch_id,
                            `predicciones_${resultado.lote_adjunto.batch_id}.xlsx`
                          )
                        }
                        className="rounded-lg bg-emerald-700 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-800"
                      >
                        Descargar Excel (.xlsx)
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Bloque Diagnóstico ML Real + Gauge compacto */}
              {ml && (
                <div className="grid gap-3 rounded-xl border border-[#e5dfd2] bg-[#faf8f3] p-3.5 sm:grid-cols-[1fr_175px] sm:items-center">
                  <div className="space-y-2">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-stone-500">
                      Diagnóstico ML Real (Herramienta 1er Parcial)
                    </p>
                    <p
                      className={`text-sm font-extrabold uppercase ${
                        mlEsPos ? "text-emerald-800" : "text-[#c8341c]"
                      }`}
                    >
                      {ml.clase} · {ml.confianza_porcentaje}% certeza
                    </p>
                    <p className="text-[11px] text-stone-500">
                      {ml.modelo_usado} · {ml.tiempo_ms} ms
                    </p>

                    {Array.isArray(ml.palabras_clave) && ml.palabras_clave.length > 0 && (
                      <div className="space-y-1 pt-1">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                          Palabras clave determinantes
                        </p>
                        <div className="flex flex-wrap gap-1">
                          {ml.palabras_clave.map((pk, idx) => (
                            <span
                              key={idx}
                              className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                                pk.polaridad === "positivo"
                                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                                  : "border-rose-200 bg-rose-50 text-rose-900"
                              }`}
                            >
                              {pk.palabra} ({pk.peso > 0 ? `+${pk.peso}` : pk.peso})
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <GaugeSentimiento
                    esPositivo={mlEsPos}
                    probPositivo={mlProbPos}
                    probNegativo={mlProbNeg}
                  />
                </div>
              )}
            </>
          )}
        </section>
      </div>

      {/* COLUMNA 2 (4/12): Copiloto Operativo · Supervisión Humana (HITL) */}
      <div className="xl:col-span-4">
        <section className="rounded-2xl border border-[#e5dfd2] border-t-4 border-t-[#c84b17] bg-white p-5 shadow-xs space-y-4">
          <div className="border-b border-stone-100 pb-3">
            <h2 className="text-base font-bold text-[#1b241e]">
              Copiloto Operativo · Supervisión Humana
            </h2>
            <p className="mt-0.5 text-xs text-stone-500">
              Asistente en vivo · Control de riesgo fuera del modelo (HITL)
            </p>
          </div>

          {resultado?.estado === "WAITING_APPROVAL" && resultado.propuesta_pendiente ? (
            <div className="space-y-3.5">
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-900">
                ⚠ Alerta en {resultado.propuesta_pendiente.argumentos.sucursal || "General"} (
                {resultado.propuesta_pendiente.argumentos.tipo_accion})
              </div>

              <div className="rounded-xl border border-[#e5dfd2] bg-[#faf8f3] p-3 text-xs text-stone-700">
                <strong className="text-[#14281d]">Diagnóstico detectado:</strong>{" "}
                {resultado.propuesta_pendiente.argumentos.resumen_diagnostico}
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">
                  Propuesta de Respuesta al Cliente (Editable):
                </label>
                <textarea
                  rows={6}
                  value={respuestaEditada}
                  onChange={(e) => setRespuestaEditada(e.target.value)}
                  className="w-full rounded-xl border border-[#dcd5c7] bg-white p-3 text-xs leading-relaxed text-[#1b241e] focus:border-[#c84b17] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-stone-600">
                    Prioridad:
                  </label>
                  <select
                    value={prioridadEditada}
                    onChange={(e) => setPrioridadEditada(e.target.value)}
                    className="w-full rounded-lg border border-[#dcd5c7] bg-white px-2.5 py-2 text-xs"
                  >
                    <option value="alta">alta</option>
                    <option value="media">media</option>
                    <option value="baja">baja</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-stone-600">
                    Motivo (si rechazas):
                  </label>
                  <input
                    type="text"
                    value={motivoRechazo}
                    onChange={(e) => setMotivoRechazo(e.target.value)}
                    placeholder="Ej. Resuelto en mesa"
                    className="w-full rounded-lg border border-[#dcd5c7] bg-white px-2.5 py-2 text-xs"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={procesandoHitl}
                  onClick={() => handleDecisionHitl("aprobar")}
                  className="flex-1 rounded-xl bg-[#c84b17] px-3.5 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-[#a63a0e] disabled:opacity-50"
                >
                  ✓ Aprobar y Registrar
                </button>
                <button
                  type="button"
                  disabled={procesandoHitl}
                  onClick={() => handleDecisionHitl("editar")}
                  className="flex-1 rounded-xl bg-[#102319] px-3.5 py-2.5 text-xs font-bold text-white transition hover:bg-[#1a3828] disabled:opacity-50"
                >
                  ✎ Guardar edición
                </button>
                <button
                  type="button"
                  disabled={procesandoHitl}
                  onClick={() => handleDecisionHitl("rechazar")}
                  className="w-full rounded-xl border border-[#dcd5c7] bg-white px-3.5 py-2 text-xs font-semibold text-stone-700 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-300 disabled:opacity-50"
                >
                  Rechazar acción
                </button>
              </div>

              <div className="rounded-xl border border-[#e5dfd2] bg-[#faf8f3] p-3 text-[11px] text-stone-600 space-y-1">
                <p className="font-bold text-[#14281d]">Acción operativa pendiente:</p>
                <p>
                  Herramienta: <code>{resultado.propuesta_pendiente.herramienta}</code>
                </p>
                <p className="text-stone-500">
                  Requiere aprobación gerencial · Checkpoint <code>{resultado.propuesta_pendiente.checkpoint_id}</code>
                </p>
              </div>
            </div>
          ) : resultado?.accion_registrada ? (
            <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-950">
              <div className="flex items-center justify-between font-bold">
                <span>✓ Acción Operativa Registrada</span>
                <span className="rounded bg-white px-2 py-0.5 font-mono text-[11px] border border-emerald-200">
                  {resultado.accion_registrada.accion_id}
                </span>
              </div>
              <p>
                <strong>Sucursal:</strong> {resultado.accion_registrada.sucursal} ·{" "}
                <strong>Prioridad:</strong> {resultado.accion_registrada.prioridad}
              </p>
              <p className="leading-relaxed">
                <strong>Respuesta aprobada:</strong> {resultado.accion_registrada.borrador_respuesta_cliente}
              </p>
            </div>
          ) : (
            <div className="space-y-3 text-xs text-stone-600">
              <div className="rounded-xl border border-[#e5dfd2] bg-[#faf8f3] p-4 space-y-2">
                <p className="font-bold text-[#14281d]">Política de aprobación en código:</p>
                <p>• <strong>Automático:</strong> clasificar reseñas ML, listar lotes, consultar alertas y métricas.</p>
                <p>• <strong>Pausa HITL:</strong> al detectar una queja negativa que amerita acción formal, el agente propone el registro y espera tu aprobación o edición aquí.</p>
              </div>
              <p className="text-[11px] text-stone-400">
                Prueba <strong>"1. Queja (Modelo ML + HITL)"</strong> para activar este panel interactivo.
              </p>
            </div>
          )}
        </section>
      </div>

      {/* COLUMNA 3 (4/12): Registro y Traza */}
      <div className="xl:col-span-4">
        <section className="rounded-2xl border border-[#e5dfd2] bg-white p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-stone-100 pb-3">
            <div>
              <h2 className="text-base font-bold text-[#1b241e]">
                Registro y Traza ({resultado?.traza?.eventos?.length || 0} eventos)
              </h2>
            </div>
            {resultado?.traza && (
              <button
                type="button"
                onClick={() => setMostrarTraza(!mostrarTraza)}
                className="rounded-lg border border-[#dcd5c7] bg-[#faf8f3] px-3 py-1 text-xs font-semibold text-stone-700 hover:bg-stone-100"
              >
                {mostrarTraza ? "Ocultar" : "Mostrar"}
              </button>
            )}
          </div>

          {!resultado?.traza ? (
            <p className="text-xs text-stone-400">
              Cuando ejecutes una consulta verás aquí las herramientas invocadas, sus argumentos JSON, la secuencia completa de eventos y el consumo de tokens.
            </p>
          ) : (
            mostrarTraza && (
              <div className="space-y-4">
                {Array.isArray(resultado.traza.herramientas_ejecutadas) &&
                  resultado.traza.herramientas_ejecutadas.length > 0 && (
                    <div className="space-y-2.5">
                      {resultado.traza.herramientas_ejecutadas.map((h, idx) => (
                        <div
                          key={idx}
                          className={`rounded-xl border p-3 text-xs ${
                            h.es_error ? "border-rose-200 bg-rose-50" : "border-[#e5dfd2] bg-[#faf8f3]"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 border-b border-stone-200/70 pb-2">
                            <span className="font-mono font-bold text-[#1b241e]">{h.nombre}</span>
                            <span className="rounded-md border border-[#e5dfd2] bg-white px-2 py-0.5 text-[10px] font-medium text-stone-600">
                              {h.nivel_riesgo}
                            </span>
                          </div>
                          <p className="mt-2 font-mono text-[11px] font-semibold text-stone-500">Args:</p>
                          <pre className="mt-0.5 whitespace-pre-wrap break-all font-mono text-[11px] text-stone-700">
                            {JSON.stringify(h.argumentos, null, 2)}
                          </pre>
                          {h.es_error && (
                            <p className="mt-2 font-mono text-[11px] text-rose-700 break-all">
                              Error: {h.resultado_resumen}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                <div className="space-y-2">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                    Secuencia de eventos
                  </p>
                  <ol className="space-y-1.5">
                    {(resultado.traza.eventos || []).map((ev) => (
                      <li
                        key={ev.paso}
                        className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs ${
                          ev.tipo === "error"
                            ? "border-rose-200 bg-rose-50 text-rose-900"
                            : "border-[#e5dfd2] bg-[#faf8f3]/80 text-[#1b241e]"
                        }`}
                      >
                        <span className="font-mono font-bold text-[#c84b17]">#{ev.paso}</span>
                        <span className="shrink-0 rounded border border-[#e5dfd2] bg-white px-1.5 py-0.5 font-mono text-[10px] text-[#14281d]">
                          {ev.tipo}
                        </span>
                        <span className="leading-snug">{ev.titulo}</span>
                      </li>
                    ))}
                  </ol>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-3">
                  <span className="text-[11px] text-stone-500">
                    {resultado.traza.uso_tokens?.llamadas
                      ? `LLM: ${resultado.traza.uso_tokens.llamadas} llamadas · ${resultado.traza.uso_tokens.tokens_entrada} in / ${resultado.traza.uso_tokens.tokens_salida} out`
                      : "Sin llamadas LLM"}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopiarTraza}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#dcd5c7] bg-[#faf8f3] px-3 py-1.5 text-[11px] font-semibold text-stone-700 hover:bg-stone-100"
                  >
                    {trazaCopiada ? "✓ Copiado" : "Copiar JSON"}
                  </button>
                </div>
              </div>
            )
          )}
        </section>
      </div>
    </div>
  );
}
