import { Client } from '@runonflux/nat-upnp'

export interface PortResult {
  ok: boolean
  publicIp?: string
  /** Що показати хосту, якщо не вдалося */
  advice?: string
  release?: () => Promise<void>
}

/** Пробує відкрити TCP-порт на роутері через UPnP і дізнатися публічну адресу */
export async function openPort(port: number): Promise<PortResult> {
  const client = new Client({ cacheGateway: true, timeout: 5000 })
  try {
    await client.createMapping({ public: port, private: port, protocol: 'TCP', description: 'Diplomatych', ttl: 3600 })
    const publicIp = await client.getPublicIp()
    return {
      ok: true,
      publicIp,
      release: async () => {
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
