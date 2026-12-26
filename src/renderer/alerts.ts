import { useSyncExternalStore } from 'react'
import { safe, t } from './i18n'
import type { NotifyEvent } from './notify'
import { getSettings } from './settings'

const OS_KEY = 'notify-os'
const SOUND_KEY = 'notify-sound'

/** Читає перемикач: за замовчуванням увімкнено, вимикає лише явне «0» */
const read = (key: string): boolean => {
  try {
    return typeof localStorage === 'undefined' || localStorage.getItem(key) !== '0'
  } catch {
    return true
  }
}

let osOn = read(OS_KEY)
let soundOn = read(SOUND_KEY)
const listeners = new Set<() => void>()

const write = (key: string, on: boolean): void => {
  try {
    localStorage.setItem(key, on ? '1' : '0')
  } catch {
    // сховище недоступне: вибір діє лише до закриття
  }
  listeners.forEach((l) => l())
}

export const getNotifyOs = (): boolean => osOn
export const getNotifySound = (): boolean => soundOn

export function setNotifyOs(on: boolean): void {
  osOn = on
  write(OS_KEY, on)
}

export function setNotifySound(on: boolean): void {
  soundOn = on
  write(SOUND_KEY, on)
}

/** Підписка меню на перемикачі сповіщень */
export function useAlertSettings(): { os: boolean; sound: boolean } {
  useSyncExternalStore((cb) => {
    listeners.add(cb)
    return () => listeners.delete(cb)
  }, () => `${osOn}${soundOn}`, () => '')
  return { os: osOn, sound: soundOn }
}

/** Тексти сповіщення за подією. `name` дає назву держави для приватного повідомлення */
export function eventText(e: NotifyEvent, name: (power: string) => string): { title: string; body: string } {
  switch (e.kind) {
    case 'phase':
      return { title: 'Diplomatych', body: t(`notify.${e.phase}`, { turn: e.turn }) }
    case 'over':
      return { title: 'Diplomatych', body: t('notify.over') }
    case 'last':
      return { title: 'Diplomatych', body: t('notify.last') }
    case 'allIn':
      return { title: 'Diplomatych', body: t('notify.allIn') }
    case 'deadline':
      return { title: 'Diplomatych', body: t('notify.deadline') }
    case 'chat':
      return { title: t('notify.chat', { power: name(e.from) }), body: safe(e.text).slice(0, 200) }
  }
}

/** Пікова гучність тону при 100 % у налаштуваннях */
const PEAK_GAIN = 0.22

/** Два короткі тони, без звукових файлів. Гучність береться з налаштувань, на нулі тиша */
export function playChime(): void {
  try {
    const Ctx = window.AudioContext
    const volume = getSettings().volume / 100
    if (!Ctx || volume <= 0) return
    const ctx = new Ctx()
    void ctx.resume()
    const start = ctx.currentTime
    for (const [i, freq] of [660, 880].entries()) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      const at = start + i * 0.16
      osc.type = 'sine'
      osc.frequency.value = freq
      gain.gain.setValueAtTime(0.0001, at)
      gain.gain.exponentialRampToValueAtTime(PEAK_GAIN * volume, at + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.28)
      osc.connect(gain).connect(ctx.destination)
      osc.start(at)
      osc.stop(at + 0.3)
    }
    window.setTimeout(() => void ctx.close(), 800)
  } catch {
    // звук недоступний: сповіщення лишається без нього
  }
}

function showSystem(title: string, body: string): void {
  if (typeof Notification === 'undefined') return
  const show = () => {
    const n = new Notification(title, { body, silent: true })
    n.onclick = () => window.focus()
  }
  try {
    if (Notification.permission === 'granted') show()
    else if (Notification.permission === 'default') void Notification.requestPermission().then((p) => p === 'granted' && show())
  } catch {
    // система не дозволила сповіщення
  }
}

/**
 * Показує події, лише якщо вікно не у фокусі. Сповіщення й мигання значка йдуть разом (перемикач сповіщень),
 * звук окремо (свій перемикач).
 */
export function alertEvents(events: NotifyEvent[], name: (power: string) => string): void {
  if (events.length === 0 || (typeof document !== 'undefined' && document.hasFocus())) return
  if (osOn) {
    for (const e of events) {
      const { title, body } = eventText(e, name)
      showSystem(title, body)
    }
    window.attention?.flash(true)
  }
  if (soundOn) playChime()
}
