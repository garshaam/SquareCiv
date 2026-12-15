import { describe, expect, it } from 'vitest'
import { LobbyStore, nextLobbyCode, normalizeCode } from '../src/net/lobby'
import { MAX_PLAYERS } from '../src/net/protocol'

describe('lobby codes', () => {
  it('issues a zero-padded 3-digit code and skips codes already in use', () => {
    expect(nextLobbyCode(new Set(), () => 0)).toBe('000')
    expect(nextLobbyCode(new Set(), () => 0.5)).toBe('500')
    expect(nextLobbyCode(new Set(['500']), () => 0.5)).toBe('000')
    expect(normalizeCode('42')).toBe('042')
    expect(normalizeCode('7')).toBe('007')
    expect(normalizeCode('482')).toBe('482')
    expect(normalizeCode('4821')).toBeNull()
    expect(normalizeCode('abc')).toBeNull()
  })

  it('creates a lobby and lets another player join with that code', () => {
    const store = new LobbyStore(() => 0.5)
    const created = store.create('host', 'Ada')
    expect(created.code).toBe('500')
    expect(created.hostId).toBe('host')
    expect(created.members.map((member) => member.name)).toEqual(['Ada'])

    const joined = store.join('friend', 'Bea', '500')
    expect(joined.ok).toBe(true)
    if (!joined.ok) return
    expect(joined.lobby.members.map((member) => member.name)).toEqual(['Ada', 'Bea'])
    expect(store.join('other', 'Cam', '999').ok).toBe(false)
    expect(store.join('late', 'Dee', 'nope').ok).toBe(false)
  })
})

describe('lobby capacity and lifetime', () => {
  it('refuses an 11th player', () => {
    const store = new LobbyStore(() => 0)
    const lobby = store.create('p0', 'Host')
    for (let i = 1; i < MAX_PLAYERS; i++) {
      const result = store.join(`p${i}`, `Player ${i}`, lobby.code)
      expect(result.ok).toBe(true)
    }
    expect(lobby.members).toHaveLength(MAX_PLAYERS)
    const extra = store.join('p10', 'Extra', lobby.code)
    expect(extra.ok).toBe(false)
    if (!extra.ok) expect(extra.error).toMatch(/full/i)
  })

  it('removes an empty lobby and promotes a new host', () => {
    const store = new LobbyStore(() => 0.5)
    const lobby = store.create('host', 'Ada')
    store.join('friend', 'Bea', lobby.code)
    const left = store.disconnect('host')
    expect(left.lobby?.hostId).toBe('friend')
    expect(left.lobby?.members.map((member) => member.id)).toEqual(['friend'])
    store.disconnect('friend')
    expect(store.get(lobby.code)).toBeUndefined()
    expect(store.lobbyOf('friend')).toBeUndefined()
  })

  it('lets only the host start, and fills empty slots with bots when asked', () => {
    const store = new LobbyStore(() => 0)
    const lobby = store.create('host', 'Ada')
    store.join('friend', 'Bea', lobby.code)
    expect(store.start('friend').ok).toBe(false)

    const humansOnly = store.start('host')
    expect(humansOnly.ok).toBe(true)
    if (!humansOnly.ok) return
    expect(humansOnly.seats.map((seat) => seat.bot)).toEqual([false, false])
    expect(lobby.phase).toBe('playing')

    store.markEnded(lobby.code)
    expect(store.setFillBots('friend', true).ok).toBe(false)
    store.returnToLobby('host')
    expect(store.setFillBots('host', true).ok).toBe(true)
    const filled = store.start('host')
    expect(filled.ok).toBe(true)
    if (!filled.ok) return
    expect(filled.seats).toHaveLength(MAX_PLAYERS)
    expect(filled.seats.filter((seat) => seat.bot)).toHaveLength(MAX_PLAYERS - 2)
    expect(filled.seats.filter((seat) => !seat.bot).map((seat) => seat.name)).toEqual(['Ada', 'Bea'])
  })

  it('drops a disconnected player from a live match without deleting the lobby', () => {
    const store = new LobbyStore(() => 0)
    const lobby = store.create('host', 'Ada')
    store.join('friend', 'Bea', lobby.code)
    store.start('host')
    const left = store.disconnect('friend')
    expect(left.inMatch).toBe(true)
    expect(left.lobby?.code).toBe(lobby.code)
    expect(left.lobby?.members.find((member) => member.id === 'friend')?.connected).toBe(false)
    expect(store.get(lobby.code)?.phase).toBe('playing')

    store.disconnect('host')
    expect(store.get(lobby.code)).toBeUndefined()
  })
})
