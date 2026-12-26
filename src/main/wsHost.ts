import { WebSocketServer, type WebSocket } from 'ws'
import { MAX_MESSAGE_BYTES } from '../shared/protocol'
import { heartbeat } from './heartbeat'
import type { Conn, GameHost } from './host'

const JOIN_TIMEOUT_MS = 10_000
const MAX_CONNECTIONS = 64

export interface Listening {
  port: number
  close(): Promise<void>
}

/** Піднімає вебсокет-сервер для хоста. Порт 0 означає «будь-який вільний». */
export function listen(host: GameHost, port: number, bind = '0.0.0.0'): Promise<Listening> {
  return new Promise((resolve, reject) => {
    const wss = new WebSocketServer({ port, host: bind, maxPayload: MAX_MESSAGE_BYTES })
    wss.once('error', reject)
    wss.on('connection', (ws: WebSocket, req) => {
      if (wss.clients.size > MAX_CONNECTIONS) return void ws.terminate()
      heartbeat(ws)
      const conn: Conn = { send: (m) => ws.readyState === ws.OPEN && ws.send(JSON.stringify(m)), close: () => ws.close(), ip: req.socket.remoteAddress }
      // Хто не приєднався за кілька секунд, відключається
      const timer = setTimeout(() => ws.close(), JOIN_TIMEOUT_MS)
      ws.on('message', (data) => {
        let raw: unknown = null
        try {
          raw = JSON.parse(data.toString())
        } catch {
          // некоректний JSON обробить host.handle як bad_message
        }
        host.handle(conn, raw)
        // Таймаут знімається лише після вдалого приєднання
        if (host.hasJoined(conn)) clearTimeout(timer)
      })
      ws.on('close', () => {
        clearTimeout(timer)
        host.disconnect(conn)
      })
      ws.on('error', () => ws.close())
    })
    wss.once('listening', () => {
      const addr = wss.address()
      resolve({
        port: typeof addr === 'object' && addr ? addr.port : port,
        close: () =>
          new Promise<void>((done) => {
            for (const c of wss.clients) c.terminate()
            wss.close(() => done())
          })
      })
    })
  })
}
