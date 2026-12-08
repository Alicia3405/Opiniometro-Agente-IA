import { useEffect, useState } from "react";
import { consultarAgente, aprobarAccionAgente } from "../services/api.js";
import GaugeSentimiento from "./GaugeSentimiento.jsx";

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
    color: "bg-amber-600",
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

const ESTILOS_ESTADO = {
  COMPLETED: { badge: "bg-emerald-100 text-emerald-900 border-emerald-200", texto: "Completado" },
  WAITING_APPROVAL: { badge: "bg-amber-100 text-amber-900 border-amber-300", texto: "Esperando aprobación humana" },
  NEEDS_INFO: { badge: "bg-sky-100 text-sky-900 border-sky-200", texto: "Solicita más información" },
  OUT_OF_SCOPE: { badge: "bg-stone-200 text-stone-800 border-stone-300", texto: "Fuera de alcance" },
  ERROR: { badge: "bg-rose-100 text-rose-900 border-rose-200", texto: "Error / Servicio no disponible" },
};

export default function AgenteRestaurantes({ borradorInicial = null }) {
  const [mensaje, setMensaje] = useState("");
  const [cargando, setCargando] = useState(false);
  const [errorRed, setErrorRed] = useState(null);
  const [resultado, setResultado] = useState(null);
  const [historial, setHistorial] = useState([]);
  const [mostrarTraza, setMostrarTraza] = useState(true);
  const [trazaCopiada, setTrazaCopiada] = useState(false);

  // Campos editables para Human-in-the-loop
  const [respuestaEditada, setRespuestaEditada] = useState("");
  const [prioridadEditada, setPrioridadEditada] = useState("alta");
  const [motivoRechazo, setMotivoRechazo] = useState("");
  const [procesandoHitl, setProcesandoHitl] = useState(false);

  useEffect(() => {
    if (borradorInicial?.texto) {
      setMensaje(borradorInicial.texto);
      setHistorial([]);
      setErrorRed(null);
    }
  }, [borradorInicial]);

  const sincronizarCamposPropuesta = (data) => {
    if (data?.propuesta_pendiente?.argumentos) {
      setRespuestaEditada(data.propuesta_pendiente.argumentos.borrador_respuesta_cliente || "");
      setPrioridadEditada(data.propuesta_pendiente.argumentos.prioridad || "alta");
      setMotivoRechazo("");
    }
  };

  const handleConsultar = async (e) => {
    e?.preventDefault();
    if (!mensaje.trim() || cargando) return;
    const textoUsuario = mensaje.trim();
    setCargando(true);
    setErrorRed(null);
    setTrazaCopiada(false);
    try {
      const data = await consultarAgente(textoUsuario, historial);
      setResultado(data);
      sincronizarCamposPropuesta(data);
      setHistorial((prev) => [
        ...prev,
        { rol: "user", texto: textoUsuario },
        { rol: "assistant", texto: data.respuesta },
      ]);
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

  // Probabilidades para el gauge cuando el agente invocó clasificar_resena_ml
  const ml = resultado?.clasificacion_ml;
  const mlEsPos = ml?.clase === "positivo";
  const mlProbDom = ml ? Number(ml.probabilidad || 0.5) : 0.5;
  const mlProbPos = ml ? (mlEsPos ? mlProbDom : 1 - mlProbDom) : 0.5;
  const mlProbNeg = ml ? (mlEsPos ? 1 - mlProbDom : mlProbDom) : 0.5;

  return (
    <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
      {/* COLUMNA IZQUIERDA (7/12): Consola de consulta + Diagnóstico ML */}
      <div className="space-y-6 lg:col-span-7">
        <section className="rounded-2xl border border-[#e5dfd2] border-t-4 border-t-[#14281d] bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-col gap-1 border-b border-stone-100 pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-bold tracking-tight text-[#1b241e]">
                Consulta al Copiloto Operativo
              </h2>
              <span className="rounded-full border border-[#e5dfd2] bg-[#faf8f2] px-3 py-0.5 text-[11px] font-semibold text-[#14281d]">
                Router · Tool Use · HITL
              </span>
            </div>
            <p className="text-sm text-stone-500">
              Enruta tu solicitud, consulta el modelo real del Opiniómetro o alertas de lotes, y solicita aprobación ante acciones críticas.
            </p>
          </div>

          {/* Botones de escenarios demo */}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
              Escenarios demo:
            </span>
            {ESCENARIOS_DEMO.map((ej, i) => (
              <button
                key={i}
                type="button"
                onClick={() => {
                  setMensaje(ej.mensaje);
                  setHistorial([]);
                  setErrorRed(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#e5dfd2] bg-[#faf8f2] px-3 py-1 text-xs font-medium text-stone-700 transition hover:bg-stone-100"
              >
                <span className={`h-2 w-2 rounded-full ${ej.color}`} />
                {ej.etiqueta}
              </button>
            ))}
          </div>

          <form onSubmit={handleConsultar} className="mt-4 space-y-3">
            <div className="relative">
              <textarea
                rows={4}
                value={mensaje}
                onChange={(e) => setMensaje(e.target.value)}
                placeholder="Escribe una reseña para auditar, pide el estado de un lote/sucursal, o prueba una consulta..."
                className="w-full resize-y rounded-xl border border-[#dcd5c7] bg-[#fdfcf9] p-4 text-sm text-[#1b241e] placeholder-stone-400 focus:border-[#c84b17] focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#c84b17]"
                disabled={cargando}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  disabled={cargando || !mensaje.trim()}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#c84b17] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#a63a0e] active:scale-95 disabled:opacity-40"
                >
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                  </svg>
                  {cargando ? "Ejecutando agente..." : "Enviar al Agente"}
                </button>
                {(mensaje || resultado) && (
                  <button
                    type="button"
                    onClick={() => {
                      setMensaje("");
                      setResultado(null);
                      setHistorial([]);
                      setErrorRed(null);
                    }}
                    className="rounded-xl border border-[#dcd5c7] bg-white px-4 py-2.5 text-sm font-medium text-stone-700 hover:bg-stone-50"
                  >
                    Nueva consulta
                  </button>
                )}
              </div>
              <span className="text-xs text-stone-400">{mensaje.length} / 4000 caracteres</span>
            </div>
          </form>
        </section>

        {errorRed && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
            <p className="font-semibold">Error de comunicación</p>
            <p className="mt-0.5 text-xs">{errorRed}</p>
          </div>
        )}

        {resultado && (
          <section className="rounded-2xl border border-[#e5dfd2] bg-white p-5 shadow-sm sm:p-6 space-y-5">
            {/* Encabezado de ruta y estado */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${estiloEstado.badge}`}>
                  {estiloEstado.texto}
                </span>
                {resultado.ruta && (
                  <span className="rounded-full border border-[#e5dfd2] bg-[#faf8f2] px-3 py-1 text-xs font-medium text-[#14281d]">
                    Ruta: <strong>{resultado.ruta}</strong>
                    {resultado.confianza_router != null && ` (${Math.round(resultado.confianza_router * 100)}%)`}
                  </span>
                )}
              </div>
              {resultado.traza?.tiempo_ms != null && (
                <span className="text-xs text-stone-500">
                  {resultado.traza.tiempo_ms} ms · ID: <code>{resultado.traza.trace_id}</code>
                </span>
              )}
            </div>

            {resultado.motivo_router && (
              <div className="rounded-xl border border-[#e5dfd2] bg-[#faf8f2] px-3.5 py-2 text-xs text-stone-600">
                <strong className="text-[#14281d]">Criterio del Router:</strong> {resultado.motivo_router}
              </div>
            )}

            <div className="whitespace-pre-line text-sm leading-relaxed text-[#1b241e]">
              {resultado.respuesta}
            </div>

            {/* Resultado real del modelo ML del 1er parcial + Gauge semicircular */}
            {ml && (
              <div className="grid gap-4 rounded-2xl border border-[#e5dfd2] bg-[#fdfcf9] p-4 sm:grid-cols-[1fr_205px] sm:items-center">
                <div className="space-y-3">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
                      Diagnóstico ML Real (Herramienta 1er Parcial)
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-lg px-2.5 py-0.5 text-sm font-extrabold uppercase ${
                          mlEsPos ? "bg-emerald-100 text-emerald-900" : "bg-rose-100 text-[#9a3412]"
                        }`}
                      >
                        {ml.clase} · {ml.confianza_porcentaje}% certeza
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-stone-500">
                      {ml.modelo_usado} · {ml.tiempo_ms} ms
                    </p>
                  </div>

                  {Array.isArray(ml.palabras_clave) && ml.palabras_clave.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                        Palabras clave determinantes
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {ml.palabras_clave.map((pk, idx) => (
                          <span
                            key={idx}
                            className={`rounded-full border px-2.5 py-0.5 text-xs font-mono ${
                              pk.polaridad === "positivo"
                                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                                : "border-rose-200 bg-rose-50 text-rose-800"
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
          </section>
        )}
      </div>

      {/* COLUMNA DERECHA (5/12): Panel Copiloto Supervisión Humana (HITL) + Traza Auditable */}
      <div className="space-y-6 lg:col-span-5">
        {/* Panel HITL / Supervisión */}
        <section className="rounded-2xl border border-[#e5dfd2] border-t-4 border-t-[#c84b17] bg-white p-5 shadow-sm space-y-4">
          <div className="border-b border-stone-100 pb-3">
            <h3 className="text-base font-bold text-[#1b241e]">
              Copiloto Operativo · Supervisión Humana
            </h3>
            <p className="text-xs text-stone-500">
              Asistente en vivo · Control de riesgo fuera del modelo (HITL)
            </p>
          </div>

          {resultado?.estado === "WAITING_APPROVAL" && resultado.propuesta_pendiente ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-900">
                Alerta en {resultado.propuesta_pendiente.argumentos.sucursal || "General"} (
                {resultado.propuesta_pendiente.argumentos.tipo_accion})
              </div>

              <div className="rounded-xl border border-[#e5dfd2] bg-[#faf8f2] p-3 text-xs text-stone-700">
                <span className="font-semibold text-[#14281d]">Diagnóstico detectado:</span>{" "}
                {resultado.propuesta_pendiente.argumentos.resumen_diagnostico}
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">
                  Propuesta de Respuesta al Cliente (Editable):
                </label>
                <textarea
                  rows={4}
                  value={respuestaEditada}
                  onChange={(e) => setRespuestaEditada(e.target.value)}
                  className="w-full rounded-xl border border-[#dcd5c7] bg-white p-3 text-xs leading-relaxed text-[#1b241e] focus:border-[#c84b17] focus:outline-none"
                />
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-stone-600">
                    Prioridad
                  </label>
                  <select
                    value={prioridadEditada}
                    onChange={(e) => setPrioridadEditada(e.target.value)}
                    className="w-full rounded-lg border border-[#dcd5c7] bg-white px-2.5 py-1.5 text-xs"
                  >
                    <option value="alta">alta</option>
                    <option value="media">media</option>
                    <option value="baja">baja</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-stone-600">
                    Motivo (si rechazas)
                  </label>
                  <input
                    type="text"
                    value={motivoRechazo}
                    onChange={(e) => setMotivoRechazo(e.target.value)}
                    placeholder="Ej. Resuelto en mesa"
                    className="w-full rounded-lg border border-[#dcd5c7] bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={procesandoHitl}
                  onClick={() => handleDecisionHitl("aprobar")}
                  className="flex-1 rounded-xl bg-[#c84b17] px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[#a63a0e] disabled:opacity-50"
                >
                  ✓ Aprobar y Registrar
                </button>
                <button
                  type="button"
                  disabled={procesandoHitl}
                  onClick={() => handleDecisionHitl("editar")}
                  className="rounded-xl border border-[#14281d] bg-[#14281d] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#1e3a2b] disabled:opacity-50"
                >
                  ✎ Guardar edición
                </button>
                <button
                  type="button"
                  disabled={procesandoHitl}
                  onClick={() => handleDecisionHitl("rechazar")}
                  className="w-full rounded-xl border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                >
                  Rechazar acción
                </button>
              </div>

              <div className="rounded-xl border border-[#e5dfd2] bg-[#faf8f2] p-3 text-[11px] text-stone-600 space-y-1.5">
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
            <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs text-emerald-950">
              <div className="flex items-center justify-between">
                <span className="font-bold">✓ Acción Operativa Registrada</span>
                <span className="rounded bg-white px-2 py-0.5 font-mono text-[11px] border border-emerald-200">
                  {resultado.accion_registrada.accion_id}
                </span>
              </div>
              <p>
                <strong>Sucursal:</strong> {resultado.accion_registrada.sucursal} ·{" "}
                <strong>Prioridad:</strong> {resultado.accion_registrada.prioridad}
              </p>
              <p>
                <strong>Respuesta aprobada:</strong> {resultado.accion_registrada.borrador_respuesta_cliente}
              </p>
            </div>
          ) : (
            <div className="space-y-3 text-xs text-stone-600">
              <div className="rounded-xl border border-[#e5dfd2] bg-[#faf8f2] p-3.5 space-y-2">
                <p className="font-semibold text-[#14281d]">Política de control activa:</p>
                <ul className="space-y-1.5 text-stone-600">
                  <li>
                    <span className="font-semibold text-emerald-800">• Automático:</span> clasificar reseñas ML, listar lotes, ver alertas y métricas.
                  </li>
                  <li>
                    <span className="font-semibold text-[#c84b17]">• Pausa HITL:</span> ante quejas negativas, propone acción operativa y borrador editable antes de guardar.
                  </li>
                </ul>
              </div>
              <p className="text-[11px] text-stone-400">
                Selecciona <strong>"1. Queja (Modelo ML + HITL)"</strong> a la izquierda para ver la pausa y aprobación en vivo.
              </p>
            </div>
          )}
        </section>

        {/* Panel de Traza Auditable */}
        {resultado?.traza && (
          <section className="rounded-2xl border border-[#e5dfd2] bg-white p-5 shadow-sm">
            <button
              type="button"
              onClick={() => setMostrarTraza(!mostrarTraza)}
              className="flex w-full items-center justify-between text-left"
            >
              <div>
                <h3 className="text-sm font-bold text-[#1b241e]">
                  Registro y Traza ({resultado.traza.eventos?.length || 0} eventos)
                </h3>
                <p className="text-[11px] text-stone-500">
                  Auditoría reproducible de ruta, herramientas y errores
                </p>
              </div>
              <span className="rounded-lg border border-[#e5dfd2] bg-[#faf8f2] px-2.5 py-1 text-xs font-semibold text-[#14281d]">
                {mostrarTraza ? "Ocultar" : "Mostrar"}
              </span>
            </button>

            {mostrarTraza && (
              <div className="mt-4 space-y-3 border-t border-stone-100 pt-3">
                {Array.isArray(resultado.traza.herramientas_ejecutadas) &&
                  resultado.traza.herramientas_ejecutadas.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                        Herramientas ejecutadas
                      </p>
                      {resultado.traza.herramientas_ejecutadas.map((h, idx) => (
                        <div
                          key={idx}
                          className={`rounded-xl border p-2.5 text-xs ${
                            h.es_error ? "border-rose-200 bg-rose-50" : "border-[#e5dfd2] bg-[#faf8f2]"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono font-bold text-[#1b241e]">{h.nombre}</span>
                            <span className="rounded bg-white px-2 py-0.5 text-[10px] border border-[#e5dfd2]">
                              {h.nivel_riesgo}
                            </span>
                          </div>
                          <p className="mt-1 font-mono text-[11px] text-stone-600 break-all">
                            Args: {JSON.stringify(h.argumentos)}
                          </p>
                          <p className="mt-1 font-mono text-[11px] text-stone-700 break-all">
                            Resultado: {h.resultado_resumen}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                      Secuencia de eventos
                    </p>
                    <button
                      type="button"
                      onClick={handleCopiarTraza}
                      className="rounded-lg border border-[#dcd5c7] bg-[#faf8f2] px-2.5 py-1 text-[11px] font-medium text-stone-700 hover:bg-stone-100"
                    >
                      {trazaCopiada ? "✓ Copiada" : "Copiar JSON"}
                    </button>
                  </div>
                  <ol className="space-y-1.5">
                    {(resultado.traza.eventos || []).map((ev) => (
                      <li
                        key={ev.paso}
                        className="flex items-start gap-2 rounded-lg border border-stone-100 bg-[#faf8f2] px-2.5 py-1.5 text-xs"
                      >
                        <span className="font-mono font-bold text-[#c84b17]">#{ev.paso}</span>
                        <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] border border-[#e5dfd2] text-[#14281d]">
                          {ev.tipo}
                        </span>
                        <span className="text-stone-800">{ev.titulo}</span>
                      </li>
                    ))}
                  </ol>
                </div>

                {resultado.traza.uso_tokens && resultado.traza.uso_tokens.llamadas > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-2.5 text-[11px] text-stone-500">
                    <span>
                      LLM: <strong>{resultado.traza.uso_tokens.llamadas}</strong> llamadas ·{" "}
                      <strong>{resultado.traza.uso_tokens.tokens_entrada}</strong> in /{" "}
                      <strong>{resultado.traza.uso_tokens.tokens_salida}</strong> out
                    </span>
                    {resultado.traza.errores?.length > 0 && (
                      <span className="font-semibold text-rose-700">
                        Errores: {resultado.traza.errores.length}
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
