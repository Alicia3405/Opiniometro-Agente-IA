/**
 * Medidor semicircular con degradado suave (rojo -> ámbar -> verde)
 * y aguja proporcional a la probabilidad real del modelo.
 */
export default function GaugeSentimiento({ esPositivo, probPositivo, probNegativo }) {
  const pPos = Math.max(0, Math.min(1, Number(probPositivo ?? 0.5)));
  const pNeg = Math.max(0, Math.min(1, Number(probNegativo ?? 1 - pPos)));
  const certezaDominante = esPositivo ? pPos : pNeg;

  // -90° = 100% negativo (izquierda), +90° = 100% positivo (derecha)
  const angulo = pPos * 180 - 90;

  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-[#e5dfd2] bg-[#faf8f3] px-4 py-4">
      <svg viewBox="0 0 200 112" className="w-48 overflow-visible" aria-hidden="true">
        <defs>
          <linearGradient id="opiniometroGaugeGrad" x1="0%" y1="50%" x2="100%" y2="50%">
            <stop offset="0%" stopColor="#d92d20" />
            <stop offset="50%" stopColor="#f59e0b" />
            <stop offset="100%" stopColor="#16a34a" />
          </linearGradient>
        </defs>

        {/* Arco pista sutil */}
        <path
          d="M 20 96 A 80 80 0 0 1 180 96"
          fill="none"
          stroke="#e8e2d5"
          strokeWidth="15"
          strokeLinecap="round"
        />

        {/* Arco con degradado continuo */}
        <path
          d="M 20 96 A 80 80 0 0 1 180 96"
          fill="none"
          stroke="url(#opiniometroGaugeGrad)"
          strokeWidth="15"
          strokeLinecap="round"
        />

        {/* Aguja */}
        <g transform={`translate(100, 96) rotate(${angulo})`}>
          <line x1="0" y1="0" x2="0" y2="-62" stroke="#1b241e" strokeWidth="3.5" strokeLinecap="round" />
          <circle cx="0" cy="0" r="6.5" fill="#1b241e" />
          <circle cx="0" cy="0" r="2.8" fill="#faf8f3" />
        </g>
      </svg>

      <div className="mt-1 grid w-full grid-cols-2 gap-3 text-center">
        <div>
          <p className={`text-2xl font-extrabold leading-none ${!esPositivo ? "text-[#b91c1c]" : "text-stone-500"}`}>
            {(pNeg * 100).toFixed(1)}%
          </p>
          <p className="mt-1 text-[10px] font-bold uppercase tracking-wider text-stone-500">Negativo</p>
        </div>
        <div>
          <p className={`text-2xl font-extrabold leading-none ${esPositivo ? "text-emerald-700" : "text-stone-500"}`}>
            {(pPos * 100).toFixed(1)}%
          </p>
          <p className="mt-1 text-[10px] font-bold uppercase tracking-wider text-stone-500">Positivo</p>
        </div>
      </div>

      <p className="mt-2.5 text-[10px] font-semibold uppercase tracking-wider text-stone-500">
        Certeza dominante: {(certezaDominante * 100).toFixed(1)}%
      </p>
    </div>
  );
}
