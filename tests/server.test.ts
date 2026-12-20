import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import { WebSocket } from 'ws'
import { createGameServer, type GameServer } from '../server/app'
import type { ServerMessage } from '../src/net/protocol'

const servers: GameServer[] = []

afterEach(async () => {
  while (servers.length > 0) {
    const game = servers.pop()
    if (game) await game.close()
  }
})

function collect(socket: WebSocket): ServerMessage[] {
  const messages: ServerMessage[] = []
  socket.on('message', (data) => {
    messages.push(JSON.parse(String(data)) as ServerMessage)
  })
  return messages
}

function opened(socket: WebSocket): Promise<void> {
  return new Promise((resolve, reject) => {
    socket.once('open', () => resolve())
    socket.once('error', reject)
  })
}

async function waitFor<T>(list: T[], pred: (item: T) => boolean, timeout = 2500): Promise<T> {
  const start = Date.now()
  while (Date.now() - start < timeout) {
    const found = list.find(pred)
    if (found) return found
    await new Promise((resolve) => setTimeout(resolve, 15))
  }
  throw new Error(`timed out waiting for a message among ${list.length}`)
}

describe('websocket match', () => {
  it('syncs two browsers worth of players through a lobby code', async () => {
    const game = createGameServer({ clientDir: '/tmp/square-civ-missing-client', tickMs: 30 })
    servers.push(game)
    await new Promise<void>((resolve) => game.http.listen(0, '127.0.0.1', () => resolve()))
    const port = (game.http.address() as AddressInfo).port

    const health = await fetch(`http://127.0.0.1:${port}/health`)
    expect(await health.text()).toBe('ok')

    const ada = new WebSocket(`ws://127.0.0.1:${port}/ws`)
    const bea = new WebSocket(`ws://127.0.0.1:${port}/ws`)
    const adaMsgs = collect(ada)
    const beaMsgs = collect(bea)
    await opened(ada)
    await opened(bea)

    ada.send(JSON.stringify({ type: 'create', name: 'Ada' }))
    const created = await waitFor(adaMsgs, (message) => message.type === 'lobby')
    if (created.type !== 'lobby') throw new Error('expected lobby')
    expect(created.lobby.code).toMatch(/^\d{3}$/)
    expect(created.you).toBeTruthy()

    bea.send(JSON.stringify({ type: 'join', name: 'Bea', code: created.lobby.code }))
    const joined = await waitFor(
      beaMsgs,
      (message) => message.type === 'lobby' && message.lobby.players.length === 2,
    )
    if (joined.type !== 'lobby') throw new Error('expected join')
    expect(joined.lobby.code).toBe(created.lobby.code)
    expect(joined.you).not.toBe(created.you)

    ada.send(JSON.stringify({ type: 'start' }))
    const adaSnap = await waitFor(adaMsgs, (message) => message.type === 'snap')
    const beaSnap = await waitFor(beaMsgs, (message) => message.type === 'snap')
    if (adaSnap.type !== 'snap' || beaSnap.type !== 'snap') throw new Error('expected snaps')
    expect(adaSnap.room).toBe(created.lobby.code)
    expect(beaSnap.room).toBe(created.lobby.code)
    expect(adaSnap.snap.players.map((player) => player.id).sort()).toEqual(
      beaSnap.snap.players.map((player) => player.id).sort(),
    )
    expect(adaSnap.snap.kind).toBe('full')

    ada.send(JSON.stringify({ type: 'dir', dir: 1 }))
    const steered = await waitFor(
      adaMsgs,
      (message) => message.type === 'snap' && message.snap.players.some((player) => player.id === adaSnap.you && player.queued === 1),
    )
    if (steered.type !== 'snap') throw new Error('expected steered snap')
    const beaSaw = await waitFor(
      beaMsgs,
      (message) => message.type === 'snap' && message.snap.seq >= steered.snap.seq && message.snap.players.some((player) => player.id === adaSnap.you && player.queued === 1),
    )
    if (beaSaw.type !== 'snap') throw new Error('expected bea to see the turn')
    expect(beaSaw.snap.players.find((player) => player.id === adaSnap.you)?.queued).toBe(1)

    bea.close()
    const ended = await waitFor(
      adaMsgs,
      (message) => message.type === 'snap' && message.snap.winnerId === adaSnap.you,
    )
    if (ended.type !== 'snap') throw new Error('expected winner')
    expect(ended.snap.players.find((player) => player.id === beaSnap.you)?.departed).toBe(true)
    expect(ended.snap.players.find((player) => player.id === beaSnap.you)?.alive).toBe(false)
  })
})
