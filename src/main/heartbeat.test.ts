import WebSocket, { WebSocketServer } from 'ws'
import { afterEach, describe, expect, it } from 'vitest'
import { heartbeat } from './heartbeat'

const servers: WebSocketServer[] = []
afterEach(() => servers.splice(0).forEach((s) => s.close()))

async function connect(autoPong: boolean): Promise<WebSocket> {
  const wss = new WebSocketServer({ port: 0, host: '127.0.0.1', autoPong })
  servers.push(wss)
  await new Promise((r) => wss.once('listening', r))
  const ws = new WebSocket(`ws://127.0.0.1:${(wss.address() as { port: number }).port}`)
  await new Promise((r) => ws.once('open', r))
  return ws
}

describe('перевірка зв’язку', () => {
  it('рве з’єднання, яке перестало відповідати', async () => {
    const ws = await connect(false)
    const closed = new Promise((r) => ws.once('close', r))
    heartbeat(ws, 20)
    expect(await closed).toBe(1006)
  })

  it('живе з’єднання не чіпає', async () => {
    const ws = await connect(true)
    heartbeat(ws, 20)
    await new Promise((r) => setTimeout(r, 200))
    expect(ws.readyState).toBe(WebSocket.OPEN)
    ws.terminate()
  })
})
