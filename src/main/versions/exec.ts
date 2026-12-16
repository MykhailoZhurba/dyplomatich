import { spawn } from 'node:child_process'

export interface RunResult {
  code: number
  stderr: string
}
/** Запускає команду й чекає кінця; без оболонки, аргументи окремим масивом */
export type Run = (cmd: string, args: string[]) => Promise<RunResult>

const RUN_TIMEOUT_MS = 15 * 60 * 1000
const STDERR_MAX = 2000

export const run: Run = (cmd, args) =>
  new Promise((resolve) => {
    let stderr = ''
    let child
    try {
      child = spawn(cmd, args, { shell: false, stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true, timeout: RUN_TIMEOUT_MS })
    } catch (e) {
      resolve({ code: -1, stderr: e instanceof Error ? e.message : String(e) })
      return
    }
    child.stderr?.on('data', (d: Buffer) => {
      if (stderr.length < STDERR_MAX) stderr += d.toString('utf8')
    })
    child.on('error', (e) => resolve({ code: -1, stderr: e.message }))
    child.on('close', (code) => resolve({ code: code ?? -1, stderr: stderr.slice(0, STDERR_MAX) }))
  })

/** Запускає окремий процес, який переживе цю програму */
export type Detach = (cmd: string, args: string[], env: NodeJS.ProcessEnv, cwd?: string) => void

export const detach: Detach = (cmd, args, env, cwd) => {
  const child = spawn(cmd, args, { shell: false, detached: true, stdio: 'ignore', env, cwd, windowsHide: false })
  child.on('error', () => undefined)
  child.unref()
}
