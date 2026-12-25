const STAR = Array.from({ length: 10 }, (_, i) => {
  const r = i % 2 ? 4.2 : 10
  const a = (Math.PI / 5) * i - Math.PI / 2
  return `${(24 + r * Math.cos(a)).toFixed(1)},${(24 + r * Math.sin(a)).toFixed(1)}`
}).join(' ')

/** Сургучна печатка: стоїть лише там, де гравець щось підписує (здати накази, прийняти договір) або вже підписав */
export function Seal({ size = 40 }: { size?: number }) {
  return (
    <svg className="seal" width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <path d="M24 2.5c4 0 5.6 2.7 9.2 3.7s6.8.2 9 3.7-.2 6.3.9 9.8 3.4 5 2.4 9-4.6 4.3-6.6 7.3-2 6.6-6 8.2-6-1-9.6-.8-6.6 2.8-10.4.6-3.1-5.4-5.7-8-6-3.3-6.3-7.6 2.6-5.3 3.2-8.9-1.2-6.9 1.8-9.7 6-1.2 9.2-2.9S20 2.5 24 2.5z" fill="#a3301f" stroke="#5f1a12" strokeWidth="1" />
      <circle cx="24" cy="24" r="14.5" fill="#8a2417" stroke="#5f1a12" strokeWidth="1" />
      <path d="M11 20a14 14 0 0 1 26 0" fill="none" stroke="#d07a63" strokeWidth="1" opacity="0.7" />
      <polygon points={STAR} fill="#b9452f" stroke="#5f1a12" strokeWidth="0.8" />
    </svg>
  )
}
