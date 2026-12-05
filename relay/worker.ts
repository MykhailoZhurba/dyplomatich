// Реле Diplomatych для Cloudflare Workers: одна Durable Object на гру. Деплой: див. relay/README.md.
// Типів Cloudflare тут немає навмисно (без залежностей), файл збирає wrangler. Уся логіка живе в ../src/relay/core.ts.
/* eslint-disable @typescript-eslint/no-explicit-any */
// @ts-expect-error модуль надає середовище Cloudflare
import { DurableObject } from 'cloudflare:workers'
import { guestClosed, guestMessage, guestOpened, hostClosed, hostMessage, type Peers } from '../src/relay/core'

declare const WebSocketPair: any

const ROOM_PATH = /^\/room\/([A-Za-z0-9_-]{8,64})$/
const HOST_KEY = /^[A-Za-z0-9_-]{16,64}$/

export default {
  async fetch(req: Request, env: any): Promise<Response> {
    const m = ROOM_PATH.exec(new URL(req.url).pathname)
    if (!m) return new Response('Diplomatych relay', { status: 200 })
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('Потрібен вебсокет', { status: 426 })
    return env.ROOMS.get(env.ROOMS.idFromName(m[1])).fetch(req)
  }
}

export class Room extends DurableObject {
  private peers(): Peers {
    const ctx = this.ctx
    return {
      host: () => ctx.getWebSockets('host')[0],
      guest: (id) => ctx.getWebSockets('g:' + id)[0],
      guestCount: () => ctx.getWebSockets('guest').length
    }
  }

  async fetch(req: Request): Promise<Response> {
    const key = new URL(req.url).searchParams.get('key')
    const [client, server] = Object.values(new WebSocketPair()) as any[]
    if (key) {
      // Хост. Ключ запам'ятовується при першому підключенні, далі кімнату може зайняти лише він.
      if (!HOST_KEY.test(key)) return new Response('Поганий ключ', { status: 400 })
      const stored = await this.ctx.storage.get('hk')
      if (stored && stored !== key) return new Response('Кімнату зайнято', { status: 403 })
      if (!stored) await this.ctx.storage.put('hk', key)
      // Нове підключення того ж хоста витісняє старе (воно могло зависнути після обриву мережі)
      for (const old of this.ctx.getWebSockets('host')) old.close(1012, 'replaced')
      this.ctx.acceptWebSocket(server, ['host'])
    } else {
      const id = crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      this.ctx.acceptWebSocket(server, ['guest', 'g:' + id])
      guestOpened(this.peers(), server, id, req.headers.get('CF-Connecting-IP') ?? undefined)
    }
    return new Response(null, { status: 101, webSocket: client } as any)
  }

  webSocketMessage(ws: any, msg: string | ArrayBuffer): void {
    if (typeof msg !== 'string') return void ws.close(1003, 'text_only')
    const tags: string[] = this.ctx.getTags(ws)
    if (tags.includes('host')) return hostMessage(this.peers(), msg)
    const id = tags.find((t) => t.startsWith('g:'))?.slice(2)
    if (id) guestMessage(this.peers(), ws, id, msg)
  }

  webSocketClose(ws: any): void {
    this.gone(ws)
    try {
      ws.close(1000)
    } catch {
      // сокет уже закритий
    }
  }

  webSocketError(ws: any): void {
    this.gone(ws)
  }

  private gone(ws: any): void {
    const tags: string[] = this.ctx.getTags(ws)
    if (tags.includes('host')) {
      // Якщо хост уже перепідключився, гравців не чіпаємо
      if (this.ctx.getWebSockets('host').some((w: any) => w !== ws)) return
      hostClosed(this.ctx.getWebSockets('guest'))
      return
    }
    const id = tags.find((t) => t.startsWith('g:'))?.slice(2)
    if (id) guestClosed(this.peers(), id)
  }
}
