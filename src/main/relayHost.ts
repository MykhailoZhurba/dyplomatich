import WebSocket from 'ws'
import { MAX_FRAME, type FromHost, type ToHost } from '../relay/core'
import { MAX_MESSAGE_BYTES } from '../shared/protocol'
import { heartbeat } from './heartbeat'
import type { Conn, GameHost } from './host'

const JOIN_TIMEOUT_MS = 10_000
/** Реле міряє кадр у символах, а в JSON символ займає до 6 байтів. З меншою межею чужинець розірвав би зв'язок хоста одним великим кадром */
const MAX_RELAY_BYTES = MAX_FRAME * 6 + 1024
const RETRY_MS = [1000, 2000, 5000, 10_000, 30_000]

export interface RelayLink {
  close(): Promise<void>
}

/**
 * Хост підключається до реле назовні й слугує для гравців «віртуальним сервером».
 * Кожен гравець реле має id, і для GameHost це звичайний Conn. Обрив зв'язку з реле: гравців відключаємо
 * і підключаємося знову з паузами, поки хост не закриє гру.
 */
export function connectRelay(host: GameHost, relayUrl: string, room: string, key: string, timeoutMs = 8000, beatMs?: number): Promise<RelayLink> {
  const url = `${relayUrl.replace(/\/$/, '')}/room/${room}?key=${key}`
  const conns = new Map<string, { conn: Conn; timer: ReturnType<typeof setTimeout> }>()
  let ws: WebSocket | null = null
  let closed = false
  let attempt = 0
  let retry: ReturnType<typeof setTimeout> | undefined

  const dropAll = () => {
    for (const { conn, timer } of conns.values()) {
      clearTimeout(timer)
      host.disconnect(conn)
    }
    conns.clear()
  }

  const open = (sock: WebSocket, c: string, ip?: string) => {
    const conn: Conn = {
      send: (m) => sock.readyState === sock.OPEN && sock.send(JSON.stringify({ c, m: JSON.stringify(m) })),
      close: () => sock.readyState === sock.OPEN && sock.send(JSON.stringify({ c, close: true })),
      ip
    }
    // Хто не приєднався за кілька секунд, відключається
    const timer = setTimeout(() => conn.close?.(), JOIN_TIMEOUT_MS)
    conns.set(c, { conn, timer })
  }

  const onFrame = (sock: WebSocket, text: string) => {
    let f: ToHost
    try {
      f = JSON.parse(text) as ToHost
    } catch {
      return
    }
    if (typeof f !== 'object' || f === null || typeof f.c !== 'string') return
    if ('open' in f) return open(sock, f.c, typeof f.ip === 'string' ? f.ip.slice(0, 64) : undefined)
    const entry = conns.get(f.c)
    if (!entry) {
      // Гравець зайшов через минуле з'єднання хоста: хай зайде знову, інакше його накази ніхто не почує
      if ('m' in f) sock.send(JSON.stringify({ c: f.c, close: true } satisfies FromHost))
      return
    }
    if ('close' in f) {
      clearTimeout(entry.timer)
      conns.delete(f.c)
      return host.disconnect(entry.conn)
    }
    if (typeof f.m !== 'string' || f.m.length > MAX_MESSAGE_BYTES) return
    let raw: unknown = null
    try {
      raw = JSON.parse(f.m)
    } catch {
      // некоректний JSON обробить host.handle як bad_message
    }
    host.handle(entry.conn, raw)
    if (host.hasJoined(entry.conn)) clearTimeout(entry.timer)
  }

  const connect = (): Promise<void> =>
    new Promise((resolve, reject) => {
      const sock = new WebSocket(url, { handshakeTimeout: timeoutMs, maxPayload: MAX_RELAY_BYTES })
      ws = sock
      let up = false
      sock.once('open', () => {
        up = true
        attempt = 0
        heartbeat(sock, beatMs)
        resolve()
      })
      sock.on('message', (data) => onFrame(sock, data.toString()))
      sock.once('unexpected-response', (_req, res) => reject(new Error(relayRefusal(res.statusCode ?? 0))))
      sock.once('error', (e) => {
        if (!up) reject(new Error(`Реле недоступне: ${e.message}`))
      })
      sock.once('close', () => {
        dropAll()
        if (!up || closed || ws !== sock) return
        // Реле пропало посеред гри: пробуємо знову, гравці перепідключаться за токеном
        scheduleRetry()
      })
    })

  const scheduleRetry = () => {
    if (closed) return
    retry = setTimeout(() => void connect().catch(() => scheduleRetry()), RETRY_MS[Math.min(attempt++, RETRY_MS.length - 1)])
  }

  return connect().then(() => ({
    close: async () => {
      closed = true
      clearTimeout(retry)
      dropAll()
      ws?.close()
    }
  }))
}

function relayRefusal(status: number): string {
  if (status === 403) return 'Реле відхилило хоста: кімната вже зайнята іншим.'
  if (status === 409) return 'Хост цієї кімнати вже підключений до реле.'
  return `Реле відмовило в підключенні (код ${status}).`
}
