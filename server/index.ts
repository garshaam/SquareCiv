import fs from 'node:fs'
import { createGameServer } from './app'

const HOST = process.env.HOST ?? '127.0.0.1'
const PORT = Number(process.env.PORT ?? 9001)
const game = createGameServer()

game.http.listen(PORT, HOST, () => {
  console.log(`Square Civ listening on http://${HOST}:${PORT}`)
})

let shuttingDown = false

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return
  shuttingDown = true
  console.log(`Square Civ shutting down (${signal})`)
  const force = setTimeout(() => {
    console.error('Square Civ shutdown timed out')
    process.exit(1)
  }, 9000)
  force.unref()
  try {
    await game.close()
    process.exit(0)
  } catch (error) {
    console.error('Square Civ shutdown failed', error)
    process.exit(1)
  }
}

process.on('SIGTERM', () => {
  void shutdown('SIGTERM')
})
process.on('SIGINT', () => {
  void shutdown('SIGINT')
})

watchLinuxAncestors(() => {
  void shutdown('ancestor-exit')
})

function linuxPpid(pid: number): number | null {
  try {
    const status = fs.readFileSync(`/proc/${pid}/status`, 'utf8')
    const match = /^PPid:\s+(\d+)/m.exec(status)
    return match ? Number(match[1]) : null
  } catch {
    return null
  }
}

function linuxAlive(pid: number): boolean {
  try {
    const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8')
    const state = stat.slice(stat.lastIndexOf(')') + 2).split(' ')[0]
    return state !== 'Z' && state !== 'X'
  } catch {
    return false
  }
}

function watchLinuxAncestors(onOrphan: () => void): void {
  if (process.platform !== 'linux') return
  const ancestors: number[] = []
  let pid = process.ppid
  while (pid > 1 && ancestors.length < 12) {
    ancestors.push(pid)
    const next = linuxPpid(pid)
    if (next === null || next === pid) break
    pid = next
  }
  if (ancestors.length === 0) return
  const timer = setInterval(() => {
    if (ancestors.some((ancestor) => !linuxAlive(ancestor))) {
      clearInterval(timer)
      onOrphan()
    }
  }, 200)
  timer.unref()
}
