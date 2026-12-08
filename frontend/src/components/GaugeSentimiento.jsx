/**
 * Medidor semicircular visual de polaridad y certeza.
 * Muestra el porcentaje real de Positivo vs Negativo y una aguja proporcional.
 */
export default function GaugeSentimiento({ esPositivo, probPositivo, probNegativo }) {
  const pPos = Math.max(0, Math.min(1, Number(probPositivo ?? (esPositivo ? 0.5 : 0.5))));
  const pNeg = Math.max(0, Math.min(1, Number(probNegativo ?? 1 - pPos)));
  const certezaDominante = esPositivo ? pPos : pNeg;

  // Ángulo de la aguja: -90° (izquierda = 100% negativo) a +90° (derecha = 100% positivo)
  const angulo = (pPos * 180) - 90;

  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-[#e5dfd2] bg-[#faf8f2] px-4 py-3.5">
      <svg viewBox="0 0 180 105" className="w-40 overflow-visible" aria-hidden="true">
        {/* Arco base gris */}
        <path
          d="M 18 90 A 72 72 0 0 1 162 90"
          fill="none"
          stroke="#e7e1d4"
          strokeWidth="14"
          strokeLinecap="round"
        />
        {/* Tramo izquierdo negativo (terracota / rojo) */}
        <path
          d="M 18 90 A 72 72 0 0 1 90 18"
          fill="none"
          stroke={esPositivo ? "#f3c7bc" : "#c84b17"}
          strokeWidth="14"
          strokeLinecap="round"
        />
        {/* Tramo derecho positivo (bosque / esmeralda) */}
        <path
          d="M 90 18 A 72 72 0 0 1 162 90"
          fill="none"
          stroke={esPositivo ? "#166534" : "#b9dec8"}
          strokeWidth="14"
          strokeLinecap="round"
        />

        {/* Aguja */}
        <g transform={`translate(90, 90) rotate(${angulo})`}>
          <line x1="0" y1="0" x2="0" y2="-56" stroke="#1b241e" strokeWidth="3.5" strokeLinecap="round" />
          <circle cx="0" cy="0" r="6" fill="#1b241e" />
          <circle cx="0" cy="0" r="2.5" fill="#e4c173" />
        </g>
      </svg>

      <div className="-mt-1 grid w-full grid-cols-2 gap-2 border-t border-[#e5dfd2] pt-2.5 text-center">
        <div>
          <p className={`text-lg font-extrabold leading-none ${!esPositivo ? "text-[#b93815]" : "text-stone-500"}`}>
            {(pNeg * 100).toFixed(1)}%
          </p>
          <p className="mt-1 text-[11px] font-medium text-stone-500">Negativo</p>
        </div>
        <div>
          <p className={`text-lg font-extrabold leading-none ${esPositivo ? "text-emerald-700" : "text-stone-500"}`}>
            {(pPos * 100).toFixed(1)}%
          </p>
          <p className="mt-1 text-[11px] font-medium text-stone-500">Positivo</p>
        </div>
      </div>

      <p className="mt-1.5 text-[10px] font-medium uppercase tracking-wider text-stone-400">
        Certeza dominante: {(certezaDominante * 100).toFixed(1)}%
      </p>
    </div>
  );
}
