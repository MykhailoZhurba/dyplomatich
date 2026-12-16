import { UI_SCALES, uiScaleLabel } from '../shared/uiScale'
import { getUiScale, setColourblind, setUiScale, useA11y } from './a11y'
import { t, useLang } from './i18n'

/** Пункти меню доступності (головне меню й меню партії): режим дальтоніка і масштаб інтерфейсу, діють одразу */
export function A11yMenu() {
  useLang()
  const { colourblind } = useA11y()
  return (
    <>
      <button className="menu-item" aria-pressed={colourblind} onClick={() => setColourblind(!colourblind)}>
        <span className="menu-title">{t(colourblind ? 'a11y.colourblind.on' : 'a11y.colourblind.off')}</span>
        <span className="menu-note">{t('a11y.colourblind.note')}</span>
      </button>
      <div className="scale-row" role="group" aria-label={t('a11y.scale')}>
        <span className="menu-title">{t('a11y.scale')}</span>
        <div className="seg">
          {UI_SCALES.map((s) => (
            <button key={s} className={getUiScale() === s ? 'active' : ''} aria-pressed={getUiScale() === s} onClick={() => setUiScale(s)}>{uiScaleLabel(s)}</button>
          ))}
        </div>
      </div>
    </>
  )
}
