import { createGameServer } from './app'

const port = Number(process.env.PORT) || 8080
const host = process.env.HOST || '0.0.0.0'
const game = createGameServer()

game.http.listen(port, host, () => {
  console.log(`Square Civ listening on http://${host}:${port}`)
})
