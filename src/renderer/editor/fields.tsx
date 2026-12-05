import { t } from '../i18n'

/** Невеликі поля форм редактора. Зміна йде «наживо», а крок скасування фіксується при завершенні (blur, відпускання). */
interface NumProps {
  label: string
  value: number | undefined
  min: number
  max: number
  step?: number
  /** undefined означає «за замовчуванням» (поле прибирається) */
  onChange: (v: number | undefined) => void
  onSettle: () => void
}

export function NumField({ label, value, min, max, step = 1, onChange, onSettle }: NumProps) {
  const parse = (s: string) => (s === '' || Number.isNaN(Number(s)) ? undefined : Math.min(max, Math.max(min, Number(s))))
  return (
    <div className="num-field">
      <label>{label}
        <input type="number" value={value ?? ''} min={min} max={max} step={step} placeholder={t('ed.auto')}
          onChange={(e) => onChange(parse(e.target.value))} onBlur={onSettle} />
      </label>
      <input type="range" aria-label={label} value={value ?? min} min={min} max={max} step={step}
        onChange={(e) => onChange(Number(e.target.value))} onPointerUp={onSettle} onKeyUp={onSettle} />
    </div>
  )
}

interface TextProps { label: string; value: string; onChange: (v: string) => void; onSettle?: () => void; placeholder?: string }

export function TextField({ label, value, onChange, onSettle, placeholder }: TextProps) {
  return (
    <label>{label}
      <input type="text" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} onBlur={onSettle} />
    </label>
  )
}
