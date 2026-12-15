import { Client } from '@runonflux/nat-upnp'

export interface PortResult {
  ok: boolean
  publicIp?: string
  /** Що показати хосту, якщо не вдалося */
  advice?: string
  release?: () => Promise<void>
}

const MAPPING_TTL_S = 3600
const RENEW_MS = 30 * 60_000

/** Пробує відкрити TCP-порт на роутері через UPnP і дізнатися публічну адресу */
export async function openPort(port: number): Promise<PortResult> {
  const client = new Client({ cacheGateway: true, timeout: 5000 })
  const map = () => client.createMapping({ public: port, private: port, protocol: 'TCP', description: 'Diplomatych', ttl: MAPPING_TTL_S })
  try {
    await map()
    const publicIp = await client.getPublicIp()
    // Роутер забуває порт через MAPPING_TTL_S, а партія триває годинами: продовжуємо заздалегідь
    const renew = setInterval(() => void map().catch(() => undefined), RENEW_MS)
    return {
      ok: true,
      publicIp,
      release: async () => {
        clearInterval(renew)
        await client.removeMapping({ public: port, protocol: 'TCP' }).catch(() => undefined)
      }
    }
  } catch (e) {
    return {
      ok: false,
      advice: `Роутер не дозволив відкрити порт автоматично (${(e as Error).message}). Відкрийте на роутері проброс порту TCP ${port} на цей ПК, дозвольте програму в брандмауері Windows, а свою публічну адресу дізнайтесь на сайті на кшталт 2ip.ua.`
    }
  }
}
