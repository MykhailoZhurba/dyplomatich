import { getLang, setLang, t, useLang, type Lang } from './i18n'

const OPTIONS: readonly [Lang, string, string][] = [['uk', 'УКР', 'Українська'], ['en', 'ENG', 'English']]

/** Перемикач мови інтерфейсу: діє одразу, вибір пам'ятається. `full` показує повні назви мов */
export function LangSwitch({ full = false }: { full?: boolean }) {
  useLang()
  return (
    <div className={`seg${full ? '' : ' lang-switch'}`} role="group" aria-label={t('lang.label')}>
      {OPTIONS.map(([lang, short, name]) => (
        <button key={lang} type="button" className="small" aria-pressed={getLang() === lang} onClick={() => setLang(lang)}>{full ? name : short}</button>
      ))}
    </div>
  )
}
