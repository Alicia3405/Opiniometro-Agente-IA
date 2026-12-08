import { useState } from "react";
import { consultarAgente, aprobarAccionAgente } from "../services/api.js";

const ESCENARIOS_DEMO = [
  {
    etiqueta: "1. Queja (Modelo ML + HITL)",
    color: "bg-rose-500",
    mensaje:
      "Analiza esta reseña de la sucursal Norte: Pésima experiencia, tardaron más de 45 minutos, la comida llegó fría y el mesero fue muy grosero.",
  },
  {
    etiqueta: "2. Reseña positiva (Automático)",
    color: "bg-emerald-500",
    mensaje:
      "Analiza esta reseña: Todo estuvo excelente, la comida riquísima y la atención muy rápida y amable.",
  },
  {
    etiqueta: "3. Alertas de lotes (Otra ruta)",
    color: "bg-orange-500",
    mensaje: "¿Qué lotes recientes tenemos procesados y qué alertas hay por sucursal?",
  },
  {
    etiqueta: "4. Solicitud incompleta",
    color: "bg-amber-500",
    mensaje: "Por favor analiza esta reseña del restaurante.",
  },
  {
    etiqueta: "5. Fuera de alcance",
    color: "bg-stone-500",
    mensaje: "¿Cuál es la capital de Francia y cómo se resuelve una integral doble?",
  },
];

const ESTILOS_ESTADO = {
  COMPLETED: { badge: "bg-emerald-100 text-emerald-800 border-emerald-200", texto: "Completado" },
  WAITING_APPROVAL: { badge: "bg-amber-100 text-amber-900 border-amber-300", texto: "Esperando aprobación humana" },
  NEEDS_INFO: { badge: "bg-sky-100 text-sky-800 border-sky-200", texto: "Solicita más información" },
  OUT_OF_SCOPE: { badge: "bg-stone-200 text-stone-800 border-stone-300", texto: "Fuera de alcance" },
  ERROR: { badge: "bg-rose-100 text-rose-800 border-rose-200", texto: "Error / Servicio no disponible" },
};

export default function AgenteRestaurantes() {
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

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-7">
        <div className="flex flex-col gap-1 border-b border-stone-100 pb-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-semibold text-orange-800">
              Router + Tool Use + Human in the Loop
            </span>
          </div>
          <h2 className="mt-1 text-xl font-bold tracking-tight text-stone-900">
            Copiloto Operativo de Restaurantes (Agente IA)
          </h2>
          <p className="text-sm text-stone-500">
            Enruta tu solicitud, consulta el clasificador real de Machine Learning del Opiniómetro o las alertas de
            lotes, y pausa acciones de impacto para tu aprobación.
          </p>
        </div>

        {/* Botones rápidos de escenarios */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-stone-400">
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
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-stone-50 px-3 py-1 text-xs font-medium text-stone-700 transition hover:bg-stone-100"
            >
              <span className={`h-2 w-2 rounded-full ${ej.color}`} />
              {ej.etiqueta}
            </button>
          ))}
        </div>

        <form onSubmit={handleConsultar} className="mt-4 space-y-3">
          <textarea
            rows={3}
            value={mensaje}
            onChange={(e) => setMensaje(e.target.value)}
            placeholder="Escribe una reseña para auditar, pide el estado de un lote/sucursal, o prueba una pregunta..."
            className="w-full resize-y rounded-xl border border-stone-300 p-4 text-sm text-stone-800 placeholder-stone-400 focus:border-orange-700 focus:outline-none focus:ring-1 focus:ring-orange-700"
            disabled={cargando}
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={cargando || !mensaje.trim()}
                className="inline-flex items-center gap-2 rounded-xl bg-stone-900 px-5 py-2.5 text-sm font-semibold text-white shadow transition hover:bg-stone-800 disabled:opacity-40"
              >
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
                  className="rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-medium text-stone-700 hover:bg-stone-50"
                >
                  Nueva consulta
                </button>
              )}
            </div>
            <span className="text-xs text-stone-400">
              {mensaje.length} / 4000 caracteres
            </span>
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
        <div className="space-y-5">
          {/* Encabezado de estado y ruta */}
          <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${estiloEstado.badge}`}>
                  {estiloEstado.texto}
                </span>
                {resultado.ruta && (
                  <span className="rounded-full bg-orange-50 border border-orange-200 px-3 py-1 text-xs font-medium text-orange-800">
                    Ruta: <strong>{resultado.ruta}</strong>
                    {resultado.confianza_router != null && ` (${Math.round(resultado.confianza_router * 100)}%)`}
                  </span>
                )}
              </div>
              {resultado.traza?.tiempo_ms != null && (
                <span className="text-xs text-stone-500">
                  {resultado.traza.tiempo_ms} ms · Trace ID: <code>{resultado.traza.trace_id}</code>
                </span>
              )}
            </div>

            {resultado.motivo_router && (
              <p className="text-xs text-stone-500">
                <strong>Criterio del Router:</strong> {resultado.motivo_router}
              </p>
            )}

            <div className="whitespace-pre-line text-sm leading-relaxed text-stone-800">
              {resultado.respuesta}
            </div>

            {/* Resultado real del modelo ML del 1er parcial */}
            {resultado.clasificacion_ml && (
              <div className="rounded-xl border border-stone-200 bg-stone-50 p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-stone-600">
                    Resultado real del servicio ML (1er Parcial)
                  </span>
                  <span className="text-xs text-stone-500">{resultado.clasificacion_ml.modelo_usado}</span>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <span
                    className={`rounded-lg px-2.5 py-0.5 font-bold uppercase ${
                      resultado.clasificacion_ml.clase === "positivo"
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-rose-100 text-rose-800"
                    }`}
                  >
                    {resultado.clasificacion_ml.clase}
                  </span>
                  <span className="text-stone-700 font-medium">
                    {resultado.clasificacion_ml.confianza_porcentaje}% certeza
                  </span>
                  <span className="text-xs text-stone-500">
                    ({resultado.clasificacion_ml.tiempo_ms} ms)
                  </span>
                </div>
                {Array.isArray(resultado.clasificacion_ml.palabras_clave) &&
                  resultado.clasificacion_ml.palabras_clave.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {resultado.clasificacion_ml.palabras_clave.map((pk, idx) => (
                        <span
                          key={idx}
                          className={`rounded-full px-2.5 py-0.5 text-xs font-mono ${
                            pk.polaridad === "positivo"
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-rose-100 text-rose-800"
                          }`}
                        >
                          {pk.palabra} ({pk.peso > 0 ? `+${pk.peso}` : pk.peso})
                        </span>
                      ))}
                    </div>
                  )}
              </div>
            )}

            {/* Acción registrada tras aprobación humana */}
            {resultado.accion_registrada && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 text-xs text-emerald-900 space-y-1">
                <p className="font-bold">
                  Acción operativa registrada ({resultado.accion_registrada.accion_id})
                </p>
                <p>
                  <strong>Sucursal:</strong> {resultado.accion_registrada.sucursal} ·{" "}
                  <strong>Tipo:</strong> {resultado.accion_registrada.tipo_accion} ·{" "}
                  <strong>Prioridad:</strong> {resultado.accion_registrada.prioridad}
                </p>
                <p>
                  <strong>Respuesta al cliente:</strong> {resultado.accion_registrada.borrador_respuesta_cliente}
                </p>
              </div>
            )}
          </section>

          {/* Panel Human-in-the-loop cuando está en pausa */}
          {resultado.estado === "WAITING_APPROVAL" && resultado.propuesta_pendiente && (
            <section className="rounded-2xl border-2 border-amber-300 bg-amber-50/70 p-6 shadow-sm space-y-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-amber-800">
                  Patrón 9 · Human in the Loop (Pausa por política de riesgo)
                </p>
                <h3 className="text-lg font-bold text-stone-900 mt-0.5">
                  Aprobar o editar acción propuesta: <code>{resultado.propuesta_pendiente.herramienta}</code>
                </h3>
                <p className="text-xs text-stone-600 mt-1">{resultado.propuesta_pendiente.motivo_pausa}</p>
              </div>

              <div className="grid gap-3 rounded-xl border border-amber-200 bg-white p-4 text-xs sm:grid-cols-2">
                <div>
                  <span className="font-semibold text-stone-500">Sucursal:</span>{" "}
                  <span className="text-stone-900">{resultado.propuesta_pendiente.argumentos.sucursal}</span>
                </div>
                <div>
                  <span className="font-semibold text-stone-500">Tipo de acción:</span>{" "}
                  <span className="text-stone-900">{resultado.propuesta_pendiente.argumentos.tipo_accion}</span>
                </div>
                <div className="sm:col-span-2">
                  <span className="font-semibold text-stone-500">Diagnóstico:</span>{" "}
                  <span className="text-stone-900">{resultado.propuesta_pendiente.argumentos.resumen_diagnostico}</span>
                </div>
              </div>

              <div className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">
                      Prioridad (editable)
                    </label>
                    <select
                      value={prioridadEditada}
                      onChange={(e) => setPrioridadEditada(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs"
                    >
                      <option value="alta">alta</option>
                      <option value="media">media</option>
                      <option value="baja">baja</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-stone-700 mb-1">
                      Motivo (solo si rechazas)
                    </label>
                    <input
                      type="text"
                      value={motivoRechazo}
                      onChange={(e) => setMotivoRechazo(e.target.value)}
                      placeholder="Ej. Ya se atendió directamente en mesa"
                      className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    Borrador de respuesta al cliente (editable)
                  </label>
                  <textarea
                    rows={3}
                    value={respuestaEditada}
                    onChange={(e) => setRespuestaEditada(e.target.value)}
                    className="w-full rounded-xl border border-stone-300 bg-white p-3 text-xs text-stone-800"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  disabled={procesandoHitl}
                  onClick={() => handleDecisionHitl("aprobar")}
                  className="rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  Aprobar tal cual
                </button>
                <button
                  type="button"
                  disabled={procesandoHitl}
                  onClick={() => handleDecisionHitl("editar")}
                  className="rounded-xl bg-amber-700 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
                >
                  Guardar edición y aprobar
                </button>
                <button
                  type="button"
                  disabled={procesandoHitl}
                  onClick={() => handleDecisionHitl("rechazar")}
                  className="rounded-xl border border-rose-300 bg-white px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                >
                  Rechazar acción
                </button>
              </div>
            </section>
          )}

          {/* Panel de Traza Auditable */}
          {resultado.traza && (
            <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
              <button
                type="button"
                onClick={() => setMostrarTraza(!mostrarTraza)}
                className="flex w-full items-center justify-between text-left"
              >
                <div>
                  <h3 className="text-sm font-bold text-stone-900">
                    Registro y Traza de Ejecución ({resultado.traza.eventos?.length || 0} eventos)
                  </h3>
                  <p className="text-xs text-stone-500">
                    Ruta, herramientas ejecutadas, resultados y errores guardados para reproducir la demostración.
                  </p>
                </div>
                <span className="text-xs font-semibold text-orange-700">
                  {mostrarTraza ? "Ocultar" : "Mostrar"}
                </span>
              </button>

              {mostrarTraza && (
                <div className="mt-4 space-y-3 border-t border-stone-100 pt-4">
                  {Array.isArray(resultado.traza.herramientas_ejecutadas) &&
                    resultado.traza.herramientas_ejecutadas.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                          Herramientas ejecutadas
                        </p>
                        {resultado.traza.herramientas_ejecutadas.map((h, idx) => (
                          <div
                            key={idx}
                            className={`rounded-xl border p-3 text-xs ${
                              h.es_error ? "border-rose-200 bg-rose-50" : "border-stone-200 bg-stone-50"
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-mono font-bold text-stone-900">{h.nombre}</span>
                              <span className="rounded bg-white px-2 py-0.5 text-[11px] border border-stone-200">
                                Riesgo: {h.nivel_riesgo}
                              </span>
                            </div>
                            <p className="mt-1 font-mono text-[11px] text-stone-600">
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
                      <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                        Secuencia de eventos
                      </p>
                      <button
                        type="button"
                        onClick={handleCopiarTraza}
                        className="rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 text-[11px] font-medium text-stone-700 hover:bg-stone-100"
                      >
                        {trazaCopiada ? "Traza copiada" : "Copiar JSON de traza"}
                      </button>
                    </div>
                    <ol className="space-y-1.5">
                      {(resultado.traza.eventos || []).map((ev) => (
                        <li
                          key={ev.paso}
                          className="flex items-start gap-2 rounded-lg border border-stone-100 bg-stone-50/70 px-3 py-2 text-xs"
                        >
                          <span className="font-mono font-bold text-orange-700">#{ev.paso}</span>
                          <span className="rounded bg-stone-200 px-1.5 py-0.5 font-mono text-[10px] text-stone-800">
                            {ev.tipo}
                          </span>
                          <span className="text-stone-800">{ev.titulo}</span>
                        </li>
                      ))}
                    </ol>
                  </div>

                  {resultado.traza.uso_tokens && resultado.traza.uso_tokens.llamadas > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-3 text-[11px] text-stone-500">
                      <span>
                        Llamadas LLM: <strong>{resultado.traza.uso_tokens.llamadas}</strong> · Tokens entrada:{" "}
                        <strong>{resultado.traza.uso_tokens.tokens_entrada}</strong> · Tokens salida:{" "}
                        <strong>{resultado.traza.uso_tokens.tokens_salida}</strong>
                      </span>
                      {resultado.traza.errores?.length > 0 && (
                        <span className="font-semibold text-rose-700">
                          Errores registrados: {resultado.traza.errores.length}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
