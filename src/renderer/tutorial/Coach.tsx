import type { Key } from '../i18n'
import { provinceName, t, unitName, useLang } from '../i18n'
import { formStatus } from '../../core'
import { paintedProvinces, resultLine, STEPS, stepKey, tutorialTargets, type TutorialCtx } from './steps'
import type { TutorialState } from './useTutorial'

interface Props {
  ctx: TutorialCtx
  tutorial: TutorialState
  onMenu: () => void
}

/** Службові рядки журналу: підсумок ходу шукаємо серед інших */
const serviceLines = (): string[] => [t('log.paintDone'), t('log.retreatDone'), t('log.formDone')]

/** Підставки в тексти кроків: імена конкретних юнітів і провінцій */
function params(c: TutorialCtx): Record<string, string | number> {
  const x = tutorialTargets(c)
  const name = (id: string | undefined): string => (id && c.map.provinces[id] ? provinceName(c.map.provinces[id]) : '')
  const st = formStatus(c.state, c.power)
  return {
    army: x.army ? unitName(x.army) : '',
    port: x.portFleet ? unitName(x.portFleet) : '',
    sea: x.seaFleet ? unitName(x.seaFleet) : '',
    to: name(x.landing),
    units: st.units,
    limit: st.limit,
    room: st.room,
    line: resultLine(c.log, serviceLines()) ?? '—',
    painted: paintedProvinces(c).map(name).join(', ')
  }
}

/** Панель тренера над бічною панеллю гри: текст кроку, прогрес, «Далі» чи пропуск. Карту не затуляє */
export function Coach({ ctx, tutorial, onMenu }: Props) {
  useLang()
  if (!tutorial.open) return null
  const { step, index } = tutorial
  const last = index === STEPS.length - 1
  return (
    <section className="card coach" aria-label={t('tutorial.title')}>
      <div className="coach-head">
        <h2>{t('tutorial.title')}</h2>
        <span className="coach-step">{t('tutorial.step', { n: index + 1, total: STEPS.length })}</span>
      </div>
      <div className="coach-dots" aria-hidden="true">
        {STEPS.map((s, i) => <span key={s.id} className={i < index ? 'done' : i === index ? 'now' : ''} />)}
      </div>
      <p className="coach-text" aria-live="polite">{t(stepKey(step, ctx) as Key, params(ctx))}</p>
      <div className="row coach-actions">
        {last ? (
          <>
            <button className="primary" onClick={tutorial.close}>{t('tutorial.continue')}</button>
            <button onClick={onMenu}>{t('tutorial.toMenu')}</button>
          </>
        ) : (
          <>
            {step.manual && <button className="primary" onClick={tutorial.next}>{t('tutorial.next')}</button>}
            {!step.manual && !step.noSkip && <button className="small ghost" onClick={tutorial.next}>{t('tutorial.skipStep')}</button>}
            <button className="small ghost" onClick={tutorial.close}>{t('tutorial.skip')}</button>
          </>
        )}
      </div>
    </section>
  )
}
