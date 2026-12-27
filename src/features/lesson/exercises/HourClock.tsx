/** Часы показывают ровный час. Цифры видны и при увеличенном размере шрифта. */
export function HourClock({ hour }: { hour: number }) {
  return (
    <svg
      role="img"
      aria-label={`На часах ${hour}:00`}
      viewBox="-100 -100 200 200"
      className="mx-auto mb-2 w-40 max-w-full sm:w-44"
    >
      <circle r="96" fill="#fff" stroke="#0e7490" strokeWidth="5" />
      {Array.from({ length: 60 }, (_, i) => (
        <path key={i} d={i % 5 ? 'M0 -90v3' : 'M0 -90v7'} transform={`rotate(${i * 6})`}
          stroke={i % 5 ? '#94a3b8' : '#155e75'} strokeWidth={i % 5 ? 1.5 : 3} />
      ))}
      {Array.from({ length: 12 }, (_, i) => {
        const angle = (i * Math.PI) / 6
        return (
          <text key={i} x={70 * Math.sin(angle)} y={-70 * Math.cos(angle) + 6}
            fill="#172554" fontSize="18" fontWeight="800" textAnchor="middle">
            {i || 12}
          </text>
        )
      })}
      <g strokeLinecap="round">
        <path d="M0 5V-53" stroke="#0e7490" strokeWidth="5" />
        <path d="M0 3V-36" stroke="#be123c" strokeWidth="9" transform={`rotate(${hour * 30})`} />
      </g>
      <circle r="6" fill="#172554" />
      <circle r="2" fill="#fff" />
    </svg>
  )
}
