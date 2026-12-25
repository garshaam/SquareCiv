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
