// Рендерить low-poly 3D моделі (three.js) у прозорі PNG: піхота й кораблі семи держав (смуги кадрів) і міста на ТЦК.
// Запуск: node tools/render-sprites.mjs [частина назви]  (потрібні devDependency three і Chromium Playwright)
// Моделі: tools/sprites/{soldiers,ships,cities}.mjs, спільне в kit.mjs.
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const { chromium } = createRequire(import.meta.url)('playwright')
const here = dirname(fileURLToPath(import.meta.url))
const threeDir = join(here, '../node_modules/three/build')
const out = join(here, '../src/renderer/assets')
const only = process.argv[2] ?? ''

// three.js і моделі віддаємо як ES-модулі з локального сервера: file:// не дозволяє імпорт модулів
const server = createServer((req, res) => {
  const name = (req.url ?? '').slice(1)
  if (!name) return void res.setHeader('content-type', 'text/html').end('<script type="module">import * as s from "/stage.mjs"; window.stage = s</script>')
  const dir = /^three[\w.]*\.js$/.test(name) ? threeDir : /^\w+\.mjs$/.test(name) ? join(here, 'sprites') : null
  if (!dir) return void res.writeHead(404).end()
  res.setHeader('content-type', 'text/javascript').end(readFileSync(join(dir, name)))
}).listen(0)

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
try {
  const page = await browser.newPage()
  page.on('pageerror', (e) => console.error(e.message))
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction('window.stage')
  const names = (await page.evaluate('stage.names()')).filter((n) => n.includes(only))
  for (const name of names) {
    const url = await page.evaluate((n) => window.stage.render(n), name)
    const file = join(out, `${name}.png`)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'))
    console.log('ok', name)
  }
} finally {
  await browser.close()
  server.close()
}
