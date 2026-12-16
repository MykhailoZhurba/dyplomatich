import { useA11y } from './a11y'
import { PatternDef } from './PatternDef'
import { powerName } from './i18n'

export interface PowerLook {
  name: string
  nameEn?: string
  color: string
}

/** Монограма держави: перші літери слів назви, не більше двох ("Австро-Угорщина" → "АУ", "Франція" → "Ф") */
export function initials(name: string): string {
  const words = name.split(/[\s-]+/).filter(Boolean)
  return words.slice(0, 2).map((w) => w[0]!.toUpperCase()).join('')
}

/** Темний чи світлий текст на кольорі держави, щоб монограму було видно */
export function inkFor(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  const lum = 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
  return lum > 0.18 ? '#141414' : '#ffffff'
}

const SHIELD = 'M2 2H22V13C22 19.5 17.5 23.5 12 26C6.5 23.5 2 19.5 2 13Z'

/** Дрібніша плитка візерунка на щиті й жетонах */
export const SMALL_PATTERN_SCALE = 0.4

/**
 * Іконка держави: щит у її кольорі з монограмою. У режимі дальтоніка, якщо відомі всі держави
 * карти (`powers`), щит несе й візерунок держави, тож іконка в списках працює як легенда карти.
 */
export function PowerIcon({ look, id, size = 20, powers }: { look: PowerLook | undefined; id: string; size?: number; powers?: Record<string, PowerLook | undefined> }) {
  const { colourblind } = useA11y()
  const index = powers ? Object.keys(powers).indexOf(id) : -1
  const patternId = `picon-${index}`
  const color = look?.color ?? '#888888'
  const name = powerName(look, id)
  const mono = initials(name)
  return (
    <svg className="power-icon" width={size} height={(size * 28) / 24} viewBox="0 0 24 28" role="img" aria-label={name}>
      <title>{name}</title>
      {colourblind && index >= 0 && <defs><PatternDef id={patternId} index={index} scale={SMALL_PATTERN_SCALE} /></defs>}
      <path d={SHIELD} fill={color} stroke="rgba(0,0,0,0.55)" strokeWidth="1.5" />
      {colourblind && index >= 0 && <path d={SHIELD} fill={`url(#${patternId})`} />}
      <path d="M4.5 4.5H19.5" stroke="rgba(255,255,255,0.35)" strokeWidth="1" />
      <text x="12" y="15.5" textAnchor="middle" dominantBaseline="middle" fill={inkFor(color)}
        fontSize={mono.length > 1 ? 9.5 : 12} fontWeight="700" fontFamily="'Segoe UI', system-ui, sans-serif">{mono}</text>
    </svg>
  )
}
