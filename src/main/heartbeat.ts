import type WebSocket from 'ws'

/** Мовчазне з'єднання Cloudflare закриває, а тихий обрив (сон ПК, інша мережа) без перевірки непомітний хвилинами */
const BEAT_MS = 30_000

/** Пінгує відкритий вебсокет. Якщо на минулий пінг відповіді нема, рве з'єднання: далі спрацює звичайне перепідключення */
export function heartbeat(ws: WebSocket, everyMs = BEAT_MS): void {
  let alive = true
  const timer = setInterval(() => {
    if (!alive) return ws.terminate()
    alive = false
    ws.ping()
  }, everyMs)
  ws.on('pong', () => { alive = true })
  ws.once('close', () => clearInterval(timer))
}
