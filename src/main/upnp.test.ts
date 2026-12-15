import { afterEach, describe, expect, it, vi } from 'vitest'

const createMapping = vi.fn(async () => undefined)
const removeMapping = vi.fn(async () => undefined)
vi.mock('@runonflux/nat-upnp', () => ({
  Client: class {
    createMapping = createMapping
    removeMapping = removeMapping
    getPublicIp = async () => '203.0.113.7'
  }
}))

const { openPort } = await import('./upnp')

afterEach(() => {
  vi.useRealTimers()
  createMapping.mockClear()
})

describe('UPnP', () => {
  it('продовжує відкритий порт, поки гру не закрито', async () => {
    vi.useFakeTimers()
    const r = await openPort(38250)
    expect(r.ok).toBe(true)
    expect(createMapping).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(31 * 60_000)
    expect(createMapping).toHaveBeenCalledTimes(2)
    await r.release?.()
    await vi.advanceTimersByTimeAsync(120 * 60_000)
    expect(createMapping).toHaveBeenCalledTimes(2)
    expect(removeMapping).toHaveBeenCalledTimes(1)
  })
})
