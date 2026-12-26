import { useEffect, useRef, useState } from 'react'
import type { ChatMessage } from '../shared/protocol'
import { CHAT_ALL, CHAT_SYSTEM, MAX_CHAT_TEXT } from '../shared/protocol'
import { getLang, powerName, safe, t, tr, useLang } from './i18n'
import { PowerIcon, type PowerLook } from './PowerIcon'
import { getSettings } from './settings'
import { ICON } from './icon'
import { Gavel, MessageSquare, Minus } from 'lucide-react'

const hhmm = (at: number) => new Date(at).toLocaleTimeString(getLang() === 'en' ? 'en-GB' : 'uk-UA', { hour: '2-digit', minute: '2-digit' })

/**
 * Канал повідомлення з погляду гравця: 'all' або співрозмовник (держава чи ведучий).
 * `power` ведучого це `CHAT_SYSTEM`; службові повідомлення хоста (без `leader`) йдуть у загальний потік.
 */
export const channelOf = (m: ChatMessage, power: string | null) => (m.to === CHAT_ALL || (m.from === CHAT_SYSTEM && !m.leader) ? CHAT_ALL : m.from === power ? m.to : m.from)

/** Моє повідомлення: коли державою керують кілька людей, товаришеве моїм не рахується */
export const isMine = (m: ChatMessage, power: string | null, you?: string) => (m.by ? m.by.id === you : m.from === power)

/** Стан чату живе над NetGame (той перемонтовується щохвилі фази), тому тут, а не в панелі */
export function useChat(own: string | null, you?: string, leader?: boolean) {
  // Ведучий листується під адресою хоста, а не держави
  const power = leader ? CHAT_SYSTEM : own
  const [all, setMessages] = useState<ChatMessage[]>([])
  // Хост міг пересадити вас в іншу державу: листування колишньої більше не показуємо
  const messages = all.filter((m) => m.to === CHAT_ALL || m.from === power || m.to === power)
  const [channel, setChannel] = useState<string>(CHAT_ALL)
  const [seen, setSeen] = useState<Record<string, number>>({})
  const [open, setOpen] = useState(() => getSettings().chatOpen)

  useEffect(() => window.net?.onChat((ms) => setMessages((old) => {
    const known = new Set(old.map((m) => m.id))
    const fresh = ms.filter((m) => !known.has(m.id))
    return fresh.length ? [...old, ...fresh].sort((a, b) => a.id - b.id) : old
  })), [])

  // Прочитаним вважаємо лише те, що видно: відкрите вікно й вибраний канал
  const last = messages.filter((m) => channelOf(m, power) === channel).at(-1)?.id ?? 0
  useEffect(() => { if (open) setSeen((s) => (s[channel] === last ? s : { ...s, [channel]: last })) }, [channel, last, open])

  const unread = (ch: string) => messages.filter((m) => channelOf(m, power) === ch && !isMine(m, power, you) && m.id > (seen[ch] ?? 0)).length
  const reset = () => { setMessages([]); setSeen({}); setChannel(CHAT_ALL) }
  return { messages, channel, setChannel, unread, open, setOpen, reset }
}

const look = (looks: Record<string, PowerLook | undefined>, p: string): PowerLook => looks[p] ?? { name: p, color: '#888' }

function Message({ m, looks }: { m: ChatMessage; looks: Record<string, PowerLook | undefined> }) {
  // Службове повідомлення хоста (напр. порушення таємного договору): його текст народився українською
  if (m.from === CHAT_SYSTEM && !m.leader) return <li className="chat-msg system"><span className="time">{hhmm(m.at)}</span> <b>{t('chat.system')}</b>: {tr(m.text)}</li>
  if (m.leader) return <li className="chat-msg"><Gavel {...ICON} /><span className="time">{hhmm(m.at)}</span> <b>{t('leader.name')}</b>: {safe(m.text)}</li>
  const from = look(looks, m.from)
  return (
    <li className="chat-msg">
      <PowerIcon look={looks[m.from]} id={m.from} size={16} powers={looks} />
      <span className="time">{hhmm(m.at)}</span> <b>{powerName(from, m.from)}</b>{m.by && <small> {safe(m.by.name)}, {t(`role.${m.by.role}`)}</small>}: {safe(m.text)}
    </li>
  )
}

interface WindowProps {
  open: boolean
  setOpen: (open: boolean) => void
  messages: ChatMessage[]
  looks: Record<string, PowerLook | undefined>
  /** Вкладки каналів; без них лише один спільний потік */
  tabs?: { id: string; label: string; unread: number; active: boolean; onPick: () => void }[]
  /** Скільки непрочитаних показати на згорнутій кнопці */
  unread: number
  /** Без onSend поле вводу не показується, замість нього `note` */
  onSend?: (text: string) => void
  note?: string
}

/** Чат окремим вікном над картою, не разом із журналом. Згортається в кнопку з лічильником нових. */
export function ChatWindow({ open, setOpen, messages, looks, tabs, unread, onSend, note }: WindowProps) {
  useLang()
  const [text, setText] = useState('')
  const end = useRef<HTMLLIElement>(null)
  const active = tabs?.find((x) => x.active)?.id
  useEffect(() => { if (open) end.current?.scrollIntoView?.({ block: 'end' }) }, [messages.length, active, open])

  if (!open) {
    return (
      <button className="chat-toggle" onClick={() => setOpen(true)} aria-label={t('chat.open')}>
        <MessageSquare {...ICON} /> {t('chat.title')}{unread > 0 && <span className="unread">{unread}</span>}
      </button>
    )
  }
  const send = () => {
    const v = text.trim()
    if (!v || !onSend) return
    onSend(v)
    setText('')
  }
  return (
    <section className="chat-window" role="dialog" aria-label={t('chat.title')}
      onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false) }}>
      <header className="chat-head">
        <h3>{t('chat.title')}</h3>
        <button className="small ghost icon-button" onClick={() => setOpen(false)} title={t('chat.hide')} aria-label={t('chat.hide')}><Minus {...ICON} /></button>
      </header>
      {tabs && tabs.length > 1 && (
        <div className="chat-tabs">
          {tabs.map((x) => (
            <button key={x.id} className={`small chat-tab${x.active ? ' active' : ''}`} aria-pressed={x.active} aria-label={x.label} title={x.label} onClick={x.onPick}>
              {x.id === CHAT_SYSTEM ? <Gavel {...ICON} /> : x.id !== CHAT_ALL && <PowerIcon look={looks[x.id]} id={x.id} size={16} powers={looks} />}
              {(x.id === CHAT_ALL || x.active) && x.label}{x.unread > 0 && <span className="unread">{x.unread}</span>}
            </button>
          ))}
        </div>
      )}
      <ul className="chat-log" aria-live="polite">
        {messages.length === 0 && <li className="empty">{t('chat.empty')}</li>}
        {messages.map((m) => <Message key={m.id} m={m} looks={looks} />)}
        <li ref={end} />
      </ul>
      {onSend
        ? <input className="chat-input" value={text} maxLength={MAX_CHAT_TEXT} placeholder={t('chat.placeholder')}
            onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') send() }} />
        : note && <p className="hint">{note}</p>}
    </section>
  )
}

interface PanelProps {
  chat: ReturnType<typeof useChat>
  power: string | null
  /** Інші держави, з якими можна листуватися */
  others: string[]
  looks: Record<string, PowerLook | undefined>
  /** Державою керують кілька людей: є внутрішня рада */
  crewed?: boolean
  /** Ви ведучий: пишете від себе, а не від держави */
  leader?: boolean
  /** Гра з ведучим: гравець може писати йому */
  led?: boolean
}

/** Мережевий чат: загальний канал, рада держави й приватні розмови з кожною державою */
export function ChatPanel({ chat, power: own, others, looks, crewed, leader, led }: PanelProps) {
  useLang()
  const power = leader ? CHAT_SYSTEM : own
  const channels = [CHAT_ALL, ...(own && crewed ? [own] : []), ...(own && led ? [CHAT_SYSTEM] : []), ...(power ? others : [])]
  const tabs = channels.map((ch) => ({
    id: ch,
    label: ch === CHAT_ALL ? t('chat.all') : ch === CHAT_SYSTEM ? t('leader.name') : ch === power ? t('chat.crew') : powerName(looks[ch], ch),
    unread: chat.unread(ch),
    active: chat.channel === ch,
    onPick: () => chat.setChannel(ch),
  }))
  return (
    <ChatWindow open={chat.open} setOpen={chat.setOpen} looks={looks} tabs={tabs}
      unread={tabs.reduce((n, x) => n + x.unread, 0)}
      messages={chat.messages.filter((m) => channelOf(m, power) === chat.channel)}
      onSend={power ? (v) => window.net?.chat(chat.channel, v) : undefined}
      note={t('chat.observer')} />
  )
}

/** Усі приватні розмови, лише читання. Вкладка адмін-панелі хоста */
export function PrivateChats({ looks }: { looks: Record<string, PowerLook | undefined> }) {
  useLang()
  const [messages, setMessages] = useState<ChatMessage[]>([])
  useEffect(() => {
    let alive = true
    const load = () => void window.net?.adminChats().then((ms) => alive && setMessages(ms))
    load()
    const timer = setInterval(load, 2000)
    return () => { alive = false; clearInterval(timer) }
  }, [])

  const pairs = new Map<string, ChatMessage[]>()
  for (const m of messages) {
    const key = [m.from, m.to].sort().join('|')
    pairs.set(key, [...(pairs.get(key) ?? []), m])
  }
  return (
    <div className="admin">
      <h3>{t('admin.private')}</h3>
      {pairs.size === 0 && <p className="empty">{t('admin.none')}</p>}
      {[...pairs].map(([key, list]) => (
        <div className="alliance" key={key}>
          <div className="who">{[...new Set(key.split('|'))].map((p) => (p === CHAT_SYSTEM ? t('leader.name') : powerName(looks[p], p))).join(t('admin.and'))}</div>
          <ul className="chat-log">{list.map((m) => <Message key={m.id} m={m} looks={looks} />)}</ul>
        </div>
      ))}
    </div>
  )
}
