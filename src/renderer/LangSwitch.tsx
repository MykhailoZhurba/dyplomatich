import { getLang, setLang, t, useLang, type Lang } from './i18n'

const OPTIONS: [Lang, string][] = [['uk', 'УКР'], ['en', 'ENG']]

/** Перемикач мови інтерфейсу: діє одразу, вибір пам'ятається */
export function LangSwitch() {
  useLang()
  return (
    <div className="seg lang-switch" role="group" aria-label={t('lang.label')}>
      {OPTIONS.map(([lang, text]) => (
        <button key={lang} className={getLang() === lang ? 'active' : ''} aria-pressed={getLang() === lang} onClick={() => setLang(lang)}>{text}</button>
      ))}
    </div>
  )
}
