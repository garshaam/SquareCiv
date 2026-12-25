import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import type { BuildingId } from '../src/game/buildings'
import { Dir } from '../src/game/direction'
import { AuthoritativeMatch } from '../src/net/match'
import { LobbyStore, lobbyView, normalizeCode, normalizeName, type Lobby } from '../src/net/lobby'
import { parseClientMessage, type ClientMessage, type ServerMessage } from '../src/net/protocol'
import { WebSocket, WebSocketServer } from 'ws'

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
}

export interface GameServer {
  http: http.Server
  close: () => Promise<void>
}

export function createGameServer(options: { clientDir?: string; tickMs?: number } = {}): GameServer {
  const clientDir = path.resolve(options.clientDir ?? path.join(process.cwd(), 'dist'))
  const tickMs = options.tickMs ?? 50
  const lobbies = new LobbyStore()
  const matches = new Map<string, AuthoritativeMatch>()
  const sockets = new Map<string, WebSocket>()

  const httpServer = http.createServer((req, res) => {
    serveClient(clientDir, req, res)
  })

  const wss = new WebSocketServer({
    server: httpServer,
    path: '/ws',
    maxPayload: 32 * 1024,
    perMessageDeflate: { threshold: 1024 },
  })

  const send = (playerId: string, message: ServerMessage): void => {
    const socket = sockets.get(playerId)
    if (!socket || socket.readyState !== WebSocket.OPEN) return
    socket.send(JSON.stringify(message))
  }

  const broadcastLobby = (lobby: Lobby): void => {
    const view = lobbyView(lobby)
    for (const member of lobby.members) {
      if (!member.connected) continue
      send(member.id, { type: 'lobby', you: member.id, lobby: view })
    }
  }

  const broadcastSnap = (lobby: Lobby, match: AuthoritativeMatch, forceFull = false): void => {
    const snap = match.snapshot(forceFull)
    for (const member of lobby.members) {
      if (!member.connected) continue
      send(member.id, { type: 'snap', you: member.id, hostId: lobby.hostId, room: lobby.code, snap })
    }
  }

  const openMatch = (lobby: Lobby, seats: { id: string; name: string; color: string; bot: boolean; money?: number }[]): void => {
    const match = new AuthoritativeMatch({
      seats,
      seed: (Date.now() % 1_000_000) + 1,
    })
    matches.set(lobby.code, match)
    broadcastLobby(lobby)
    broadcastSnap(lobby, match, true)
  }

  const handle = (playerId: string, message: ClientMessage): void => {
    if (message.type === 'create') {
      const lobby = lobbies.create(playerId, normalizeName(message.name))
      console.log(`lobby ${lobby.code} created`)
      broadcastLobby(lobby)
      return
    }
    if (message.type === 'join') {
      const code = normalizeCode(message.code)
      const result = lobbies.join(playerId, message.name, code ?? message.code)
      if (!result.ok) {
        send(playerId, { type: 'error', message: result.error })
        return
      }
      console.log(`lobby ${result.lobby.code} joined by ${normalizeName(message.name)}`)
      broadcastLobby(result.lobby)
      return
    }
    if (message.type === 'leave') {
      const left = lobbies.disconnect(playerId)
      if (left.inMatch && left.lobby) matches.get(left.lobby.code)?.abandon(playerId)
      if (left.lobby) broadcastLobby(left.lobby)
      else dropEmptyMatches()
      return
    }
    if (message.type === 'fill') {
      const result = lobbies.setFillBots(playerId, message.on)
      if (!result.ok) {
        send(playerId, { type: 'error', message: result.error })
        return
      }
      broadcastLobby(result.lobby)
      return
    }
    if (message.type === 'start') {
      const result = lobbies.start(playerId)
      if (!result.ok) {
        send(playerId, { type: 'error', message: result.error })
        return
      }
      console.log(`lobby ${result.lobby.code} started (${result.seats.length} seats)`)
      openMatch(result.lobby, result.seats)
      return
    }
    if (message.type === 'rematch') {
      const result = lobbies.rematch(playerId)
      if (!result.ok) {
        send(playerId, { type: 'error', message: result.error })
        return
      }
      openMatch(result.lobby, result.seats)
      return
    }
    if (message.type === 'lobby') {
      const result = lobbies.returnToLobby(playerId)
      if (!result.ok) {
        send(playerId, { type: 'error', message: result.error })
        return
      }
      matches.delete(result.lobby.code)
      broadcastLobby(result.lobby)
      return
    }

    const lobby = lobbies.lobbyOf(playerId)
    const match = lobby ? matches.get(lobby.code) : undefined
    if (!lobby || !match || lobby.phase !== 'playing') return
    if (message.type === 'dir') {
      match.direction(playerId, message.dir as (typeof Dir)[keyof typeof Dir])
      return
    }
    if (message.type === 'build') {
      match.build(playerId, message.x, message.y, message.building as BuildingId)
    }
  }

  wss.on('connection', (socket) => {
    const playerId = randomUUID()
    sockets.set(playerId, socket)
    const alive = socket as WebSocket & { isAlive?: boolean }
    alive.isAlive = true
    socket.on('pong', () => {
      alive.isAlive = true
    })
    socket.on('message', (data) => {
      let parsed: unknown
      try {
        parsed = JSON.parse(String(data))
      } catch {
        return
      }
      const message = parseClientMessage(parsed)
      if (!message) return
      try {
        handle(playerId, message)
      } catch (error) {
        console.error('Square Civ message failed', error)
        send(playerId, { type: 'error', message: 'Something went wrong.' })
      }
    })
    socket.on('close', () => {
      sockets.delete(playerId)
      const left = lobbies.disconnect(playerId)
      if (left.inMatch) {
        if (left.lobby) {
          matches.get(left.lobby.code)?.abandon(playerId)
          broadcastLobby(left.lobby)
        } else {
          /* empty lobby already removed */
        }
      } else if (left.lobby) {
        broadcastLobby(left.lobby)
      }
      if (!left.lobby) dropEmptyMatches()
    })
  })

  const dropEmptyMatches = (): void => {
    for (const code of matches.keys()) {
      if (!lobbies.get(code)) matches.delete(code)
    }
  }

  let last = Date.now()
  const tickTimer = setInterval(() => {
    const now = Date.now()
    const dt = Math.min(200, Math.max(0, now - last))
    last = now
    for (const [code, match] of matches) {
      const lobby = lobbies.get(code)
      if (!lobby || lobby.phase === 'lobby') {
        matches.delete(code)
        continue
      }
      if (lobby.phase === 'ended') continue
      match.step(dt)
      broadcastSnap(lobby, match, false)
      if (match.state.winnerId) lobbies.markEnded(code)
    }
  }, tickMs)

  const pingTimer = setInterval(() => {
    for (const socket of wss.clients) {
      const alive = socket as WebSocket & { isAlive?: boolean }
      if (alive.isAlive === false) {
        socket.terminate()
        continue
      }
      alive.isAlive = false
      socket.ping()
    }
  }, 10_000)

  return {
    http: httpServer,
    close: () =>
      new Promise((resolve) => {
        clearInterval(tickTimer)
        clearInterval(pingTimer)
        for (const socket of wss.clients) socket.terminate()
        wss.close()
        httpServer.close(() => resolve())
        httpServer.closeAllConnections()
      }),
  }
}

function serveClient(clientDir: string, req: http.IncomingMessage, res: http.ServerResponse): void {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'content-type': 'text/plain; charset=utf-8' })
    res.end('Method not allowed')
    return
  }
  const url = new URL(req.url ?? '/', 'http://localhost')
  if (url.pathname === '/health') {
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' })
    res.end('ok')
    return
  }
  const rel = decodeURIComponent(url.pathname).replace(/^\/+/, '')
  if (rel.includes('\0')) {
    res.writeHead(400)
    res.end()
    return
  }
  const root = path.resolve(clientDir)
  let file = path.resolve(root, rel)
  if (file !== root && !file.startsWith(root + path.sep)) {
    res.writeHead(403)
    res.end()
    return
  }
  const missingHtml = () => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    res.end('<!doctype html><title>Square Civ</title><p>Client is not built yet. Run npm run build.</p>')
  }
  let stat: fs.Stats | null = null
  try {
    stat = fs.statSync(file)
  } catch {
    stat = null
  }
  if (!rel || !stat || stat.isDirectory()) {
    if (rel && path.extname(rel)) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
      res.end('Not found')
      return
    }
    file = path.join(root, 'index.html')
    try {
      stat = fs.statSync(file)
    } catch {
      missingHtml()
      return
    }
  }
  const ext = path.extname(file)
  const cache = ext === '.html' ? 'no-cache' : 'public, max-age=86400'
  res.writeHead(200, {
    'content-type': TYPES[ext] ?? 'application/octet-stream',
    'cache-control': cache,
  })
  if (req.method === 'HEAD') {
    res.end()
    return
  }
  fs.createReadStream(file).pipe(res)
}
