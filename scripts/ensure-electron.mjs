// Докачує бінарник Electron, якщо його немає. Починаючи з Electron 45 у пакета немає postinstall:
// бінарник качається лише при require('electron'), а electron-vite його не викликає й падає з «Electron uninstall».
// Запускається автоматично перед `npm run dev` та `npm run preview` і після `npm install`.
import { existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath, URL } from 'node:url'
import console from 'node:console'
import process from 'node:process'

const dir = new URL('../node_modules/electron/', import.meta.url)
const installJs = new URL('install.js', dir)

// У CI бінарник не потрібен (збірка й тести без вікна)
if (process.env['CI'] && process.argv[2] === '--if-not-ci') process.exit(0)
if (!existsSync(installJs)) {
  console.error('Пакет electron не встановлено. Виконайте npm ci.')
  process.exit(1)
}
if (existsSync(new URL('path.txt', dir))) process.exit(0)

console.log('Завантажую Electron (один раз, десь 100 МБ)...')
const r = spawnSync(process.execPath, [fileURLToPath(installJs)], { stdio: 'inherit' })
if (r.status !== 0) {
  console.error('Не вдалося завантажити Electron. Перевірте інтернет і запустіть команду знову.')
  process.exit(r.status ?? 1)
}
