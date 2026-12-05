import { Fragment, type ReactNode } from 'react'
import { t, useLang, type Key } from './i18n'
import { Examples } from './guide/GuideExamples'

interface Props {
  onBack: () => void
}

const SECTION_IDS = ['goal', 'map', 'phases', 'orders', 'examples', 'battles', 'retreat', 'form', 'alliances', 'controls', 'net', 'editor'] as const
type SectionId = (typeof SECTION_IDS)[number]

/** Простий розбір розмітки в рядках словника: **жирний** і `код` */
function rich(text: string): ReactNode {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((part, i) => {
    if (part.startsWith('**')) return <b key={i}>{part.slice(2, -2)}</b>
    if (part.startsWith('`')) return <code key={i}>{part.slice(1, -1)}</code>
    return <Fragment key={i}>{part}</Fragment>
  })
}

const key = (id: string, n: number | string) => `guide.${id}.${n}` as Key

/** Список пунктів розділу: ключі guide.<id>.1 ... guide.<id>.<count> */
const Items = ({ id, count, ordered }: { id: string; count: number; ordered?: boolean }) => {
  const items = Array.from({ length: count }, (_, i) => <li key={i}>{rich(t(key(id, i + 1)))}</li>)
  return ordered ? <ol>{items}</ol> : <ul>{items}</ul>
}

/** Пункт наказу: кольорова назва зі стрілкою й пояснення */
const OrderItem = ({ id, color }: { id: string; color?: string }) => (
  <li>
    {color ? <b style={{ color }}>{t(key(id, 'name'))}</b> : <b>{t(key(id, 'name'))}</b>}: {rich(t(key(id, 'text')))}
  </li>
)

function Section({ id, children }: { id: SectionId; children: ReactNode }) {
  return (
    <section id={id} className="guide-section">
      <h2>{t(`guide.title.${id}` as Key)}</h2>
      {children}
    </section>
  )
}

/** Інструкція для гравців: правила гри та робота із застосунком */
export function Guide({ onBack }: Props) {
  useLang()
  const go = (id: string) => (e: React.MouseEvent) => {
    e.preventDefault()
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  return (
    <div className="guide-scroll">
      <article className="guide card">
        <button className="ghost" onClick={onBack}>{t('guide.back')}</button>
        <h1>{t('guide.h1')}</h1>
        <p className="lead">{t('guide.lead')}</p>
        <nav className="toc" aria-label={t('guide.toc')}>
          {SECTION_IDS.map((id) => <a key={id} href={`#${id}`} onClick={go(id)}>{t(`guide.title.${id}` as Key)}</a>)}
        </nav>

        <Section id="goal"><Items id="goal" count={4} /></Section>
        <Section id="map"><Items id="map" count={7} /></Section>
        <Section id="phases">
          <p>{rich(t('guide.phases.intro'))}</p>
          <Items id="phases" count={4} />
        </Section>
        <Section id="orders">
          <p>{t('guide.orders.intro')}</p>
          <ul>
            <OrderItem id="orders.hold" />
            <OrderItem id="orders.move" color="#d22" />
            <OrderItem id="orders.relocate" color="#e8832a" />
            <OrderItem id="orders.supportMove" color="#e6c200" />
            <OrderItem id="orders.supportHold" color="#2a2" />
            <OrderItem id="orders.convoy" color="#27c" />
          </ul>
        </Section>
        <Section id="examples"><Examples rich={rich} /></Section>
        <Section id="battles"><Items id="battles" count={5} /></Section>
        <Section id="retreat"><Items id="retreat" count={3} /></Section>
        <Section id="form"><Items id="form" count={4} /></Section>
        <Section id="alliances"><Items id="alliances" count={7} /></Section>
        <Section id="controls"><Items id="controls" count={5} /></Section>
        <Section id="net">
          <Items id="net" count={6} ordered />
          <p className="hint">{rich(t('guide.net.hint'))}</p>
        </Section>
        <Section id="editor"><p>{rich(t('guide.editor.text'))}</p></Section>

        <button className="ghost" onClick={onBack}>{t('guide.back')}</button>
      </article>
    </div>
  )
}
