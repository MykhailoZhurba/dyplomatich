// Логіка реле без залежності від Cloudflare: працює з абстрактними сокетами, тож перевіряється тестами.
// Схема: хост і гравці підключаються до реле назовні. Гравець бачить хоста як звичайний вебсокет-сервер.
// Реле пересилає кадри {c: id гравця, m: текст} між гравцем і хостом і нічого в них не розбирає.

export interface Sock {
  send(text: string): void
  close(code?: number, reason?: string): void
}

/** Кадри хоста до реле: надіслати гравцю c текст m, або закрити з'єднання c */
export type FromHost = { c: string; m: string } | { c: string; close: true }
/** Кадри реле до хоста: гравець відкрився (з адресою), закрився чи надіслав текст */
export type ToHost = { c: string; open: true; ip?: string } | { c: string; close: true } | { c: string; m: string }

export const MAX_FRAME = 70 * 1024
export const MAX_GUESTS = 64
export const CLOSE_HOST_OFFLINE = 4001
export const CLOSE_ROOM_FULL = 4002

export interface Peers {
  host(): Sock | undefined
  guest(id: string): Sock | undefined
  guestCount(): number
}

const isId = (x: unknown): x is string => typeof x === 'string' && /^[A-Za-z0-9]{1,16}$/.test(x)

/** Новий гравець: повідомляємо хосту або одразу відмовляємо. Повертає false, якщо гравця не прийнято. */
export function guestOpened(peers: Peers, ws: Sock, id: string, ip?: string): boolean {
  const host = peers.host()
  if (!host) {
    ws.close(CLOSE_HOST_OFFLINE, 'host_offline')
    return false
  }
  if (peers.guestCount() > MAX_GUESTS) {
    ws.close(CLOSE_ROOM_FULL, 'room_full')
    return false
  }
  host.send(JSON.stringify({ c: id, open: true, ...(ip ? { ip } : {}) } satisfies ToHost))
  return true
}

export function guestMessage(peers: Peers, ws: Sock, id: string, text: string): void {
  const host = peers.host()
  if (!host) return void ws.close(CLOSE_HOST_OFFLINE, 'host_offline')
  if (text.length > MAX_FRAME) return void ws.close(1009, 'too_big')
  host.send(JSON.stringify({ c: id, m: text } satisfies ToHost))
}

export function guestClosed(peers: Peers, id: string): void {
  peers.host()?.send(JSON.stringify({ c: id, close: true } satisfies ToHost))
}

/** Кадр від хоста: передати гравцю чи закрити його. Сміття ігноруємо. */
export function hostMessage(peers: Peers, text: string): void {
  if (text.length > MAX_FRAME) return
  let f: unknown
  try {
    f = JSON.parse(text)
  } catch {
    return
  }
  if (typeof f !== 'object' || f === null) return
  const o = f as Record<string, unknown>
  if (!isId(o['c'])) return
  const guest = peers.guest(o['c'])
  if (!guest) return
  if (o['close'] === true) guest.close(1000, 'closed_by_host')
  else if (typeof o['m'] === 'string') guest.send(o['m'])
}

/**
 * Хост підключився (можливо, знову). Старе з'єднання могло тихо зависнути, тож його витісняємо, а гравців, які зайшли
 * через нього, відключаємо: новий хост про них не знає. Вони самі повернуться за токеном.
 */
export function hostOpened(old: Sock[], guests: Sock[]): void {
  for (const h of old) h.close(1012, 'replaced')
  hostClosed(guests)
}

/** Хост пішов: усіх гравців відключаємо, вони перепідключаться за токеном, коли хост повернеться */
export function hostClosed(guests: Sock[]): void {
  for (const g of guests) g.close(CLOSE_HOST_OFFLINE, 'host_offline')
}
