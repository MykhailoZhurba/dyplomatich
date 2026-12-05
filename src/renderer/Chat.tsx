import { useEffect, useRef, useState } from 'react'
import type { ChatMessage } from '../shared/protocol'
import { CHAT_ALL, MAX_CHAT_TEXT } from '../shared/protocol'
import { getLang, powerName, t, useLang } from './i18n'

export interface PowerLook {
  name: string
  nameEn?: string
  color: string
}

const hhmm = (at: number) => new Date(at).toLocaleTimeString(getLang() === 'en' ? 'en-GB' : 'uk-UA', { hour: '2-digit', minute: '2-digit' })

/** Канал повідомлення з погляду гравця: 'all' або держава співрозмовника */
const channelOf = (m: ChatMessage, power: string | null) => (m.to === CHAT_ALL ? CHAT_ALL : m.from === power ? m.to : m.from)

/** Стан чату живе над NetGame (той перемонтовується щохвилі фази), тому тут, а не в панелі */
export function useChat(power: string | null) {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [channel, setChannel] = useState<string>(CHAT_ALL)
  const [seen, setSeen] = useState<Record<string, number>>({})

  useEffect(() => window.net?.onChat((ms) => setMessages((old) => {
    const known = new Set(old.map((m) => m.id))
    const fresh = ms.filter((m) => !known.has(m.id))
    return fresh.length ? [...old, ...fresh].sort((a, b) => a.id - b.id) : old
  })), [])

  const last = messages.filter((m) => channelOf(m, power) === channel).at(-1)?.id ?? 0
  useEffect(() => setSeen((s) => (s[channel] === last ? s : { ...s, [channel]: last })), [channel, last])

  const unread = (ch: string) => messages.filter((m) => channelOf(m, power) === ch && m.from !== power && m.id > (seen[ch] ?? 0)).length
  return { messages, channel, setChannel, unread, reset: () => { setMessages([]); setSeen({}); setChannel(CHAT_ALL) } }
}

interface PanelProps {
  chat: ReturnType<typeof useChat>
  power: string | null
  /** Інші держави, з якими можна листуватися */
  others: string[]
  looks: Record<string, PowerLook | undefined>
}

const look = (looks: PanelProps['looks'], p: string): PowerLook => looks[p] ?? { name: p, color: '#888' }

export function Message({ m, looks }: { m: ChatMessage; looks: PanelProps['looks'] }) {
  const from = look(looks, m.from)
  return (
    <li className="chat-msg">
      <span className="time">{hhmm(m.at)}</span> <b style={{ color: from.color }}>{powerName(from, m.from)}</b>: {m.text}
    </li>
  )
}

export function ChatPanel({ chat, power, others, looks }: PanelProps) {
  useLang()
  const [text, setText] = useState('')
  const end = useRef<HTMLLIElement>(null)
  const shown = chat.messages.filter((m) => channelOf(m, power) === chat.channel)
  useEffect(() => end.current?.scrollIntoView?.({ block: 'end' }), [shown.length, chat.channel])

  const send = () => {
    const t = text.trim()
    if (!t || !power) return
    window.net?.chat(chat.channel, t)
    setText('')
  }
  const tab = (ch: string, label: string) => {
    const n = chat.unread(ch)
    return (
      <button key={ch} className={`small chat-tab${chat.channel === ch ? ' active' : ''}`} onClick={() => chat.setChannel(ch)}>
        {label}{n > 0 && <span className="unread">{n}</span>}
      </button>
    )
  }

  return (
    <section className="card">
      <h3>{t('chat.title')}</h3>
      <div className="row">
        {tab(CHAT_ALL, t('chat.all'))}
        {power && others.map((o) => tab(o, powerName(looks[o], o)))}
      </div>
      <ul className="chat-log">
        {shown.map((m) => <Message key={m.id} m={m} looks={looks} />)}
        <li ref={end} />
      </ul>
      {power
        ? <input className="chat-input" value={text} maxLength={MAX_CHAT_TEXT} placeholder={t('chat.placeholder')}
            onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') send() }} />
        : <p className="hint">{t('chat.observer')}</p>}
    </section>
  )
}

/** Адмін-панель хоста: лише читання всіх приватних розмов. Закрита за замовчуванням. */
export function AdminPanel({ looks }: { looks: PanelProps['looks'] }) {
  useLang()
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  useEffect(() => {
    if (!open) return
    let alive = true
    const load = () => void window.net?.adminChats().then((ms) => alive && setMessages(ms))
    load()
    const timer = setInterval(load, 2000)
    return () => { alive = false; clearInterval(timer) }
  }, [open])

  const pairs = new Map<string, ChatMessage[]>()
  for (const m of messages) {
    const key = [m.from, m.to].sort().join('|')
    pairs.set(key, [...(pairs.get(key) ?? []), m])
  }
  return (
    <section className="card">
      <button className="small" onClick={() => setOpen(!open)}>{open ? t('admin.close') : t('admin.open')}</button>
      {open && (
        <div className="admin">
          <h3>{t('admin.private')}</h3>
          {pairs.size === 0 && <p className="empty">{t('admin.none')}</p>}
          {[...pairs].map(([key, list]) => (
            <div className="alliance" key={key}>
              <div className="who">{key.split('|').map((p) => powerName(looks[p], p)).join(t('admin.and'))}</div>
              <ul className="chat-log">{list.map((m) => <Message key={m.id} m={m} looks={looks} />)}</ul>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
