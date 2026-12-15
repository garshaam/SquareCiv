import { BOT_ROSTER, BOT_STARTING_MONEY, HUMAN_STARTING_MONEY } from '../config'
import type { MatchSeat } from '../game/engine'
import { MAX_PLAYERS, type LobbyView } from './protocol'

export { MAX_PLAYERS }

export interface LobbyMember {
  id: string
  name: string
  color: string
  connected: boolean
}

export interface Lobby {
  code: string
  hostId: string
  members: LobbyMember[]
  fillBots: boolean
  phase: 'lobby' | 'playing' | 'ended'
}

export type LobbyResult = { ok: true; lobby: Lobby } | { ok: false; error: string }

export type StartResult = { ok: true; lobby: Lobby; seats: MatchSeat[] } | { ok: false; error: string }

/** Ten distinct human colors. Bots keep the roster palette. */
export const PLAYER_COLORS = [
  '#ffd56a',
  '#7eb6ff',
  '#ff7b93',
  '#3ddeb0',
  '#d392ff',
  '#ffb15a',
  '#5ce0ea',
  '#f4f1ea',
  '#c6f25a',
  '#ff8ad4',
] as const

export function normalizeName(input: string): string {
  const clean = input.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 16)
  return clean.length > 0 ? clean : 'Player'
}

/** Accept 1–3 digits and pad so "42" joins lobby 042. */
export function normalizeCode(input: string): string | null {
  const digits = input.replace(/\D/g, '')
  if (digits.length === 0 || digits.length > 3) return null
  return digits.padStart(3, '0')
}

export function nextLobbyCode(taken: ReadonlySet<string>, rng: () => number): string {
  if (taken.size >= 1000) throw new Error('No lobby codes left')
  for (let attempt = 0; attempt < 2000; attempt++) {
    const code = String(Math.floor(rng() * 1000)).padStart(3, '0')
    if (!taken.has(code)) return code
  }
  for (let n = 0; n < 1000; n++) {
    const code = String(n).padStart(3, '0')
    if (!taken.has(code)) return code
  }
  throw new Error('No lobby codes left')
}

function shade(hex: string): string {
  const n = Number.parseInt(hex.slice(1), 16)
  const channel = (value: number) => Math.min(255, Math.round(value * 0.72 + 50))
  const r = channel((n >> 16) & 255)
  const g = channel((n >> 8) & 255)
  const b = channel(n & 255)
  const hexByte = (value: number) => value.toString(16).padStart(2, '0')
  return `#${hexByte(r)}${hexByte(g)}${hexByte(b)}`
}

export function seatsForLobby(lobby: Lobby): MatchSeat[] {
  const humans: MatchSeat[] = lobby.members
    .filter((member) => member.connected)
    .map((member) => ({
      id: member.id,
      name: member.name,
      color: member.color,
      bot: false,
      money: HUMAN_STARTING_MONEY,
    }))
  if (!lobby.fillBots) return humans
  const seats = [...humans]
  let index = 0
  while (seats.length < MAX_PLAYERS) {
    const roster = BOT_ROSTER[index % BOT_ROSTER.length]
    const cycle = Math.floor(index / BOT_ROSTER.length)
    seats.push({
      id: `bot-${index}`,
      name: cycle === 0 ? roster.name : `${roster.name} ${cycle + 1}`,
      color: cycle === 0 ? roster.color : shade(roster.color),
      bot: true,
      money: BOT_STARTING_MONEY,
    })
    index++
  }
  return seats
}

export function lobbyView(lobby: Lobby): LobbyView {
  return {
    code: lobby.code,
    hostId: lobby.hostId,
    phase: lobby.phase,
    fillBots: lobby.fillBots,
    maxPlayers: MAX_PLAYERS,
    players: lobby.members.map((member) => ({
      id: member.id,
      name: member.name,
      color: member.color,
      connected: member.connected,
    })),
  }
}

export interface DisconnectResult {
  lobby: Lobby | null
  /** True when the player left during a match and should be removed from the sim. */
  inMatch: boolean
}

export class LobbyStore {
  private readonly lobbies = new Map<string, Lobby>()
  private readonly byPlayer = new Map<string, string>()

  constructor(private readonly rng: () => number = Math.random) {}

  get(code: string): Lobby | undefined {
    return this.lobbies.get(code)
  }

  lobbyOf(playerId: string): Lobby | undefined {
    const code = this.byPlayer.get(playerId)
    return code ? this.lobbies.get(code) : undefined
  }

  create(playerId: string, name: string): Lobby {
    this.disconnect(playerId)
    const code = nextLobbyCode(new Set(this.lobbies.keys()), this.rng)
    const lobby: Lobby = {
      code,
      hostId: playerId,
      members: [{ id: playerId, name: normalizeName(name), color: PLAYER_COLORS[0], connected: true }],
      fillBots: false,
      phase: 'lobby',
    }
    this.lobbies.set(code, lobby)
    this.byPlayer.set(playerId, code)
    return lobby
  }

  join(playerId: string, name: string, rawCode: string): LobbyResult {
    const code = normalizeCode(rawCode)
    if (!code) return { ok: false, error: 'Enter a 3-digit code.' }
    const lobby = this.lobbies.get(code)
    if (!lobby) return { ok: false, error: 'No lobby with that code.' }
    if (lobby.phase !== 'lobby') return { ok: false, error: 'That match has already started.' }
    if (lobby.members.some((member) => member.id === playerId)) return { ok: true, lobby }
    const connected = lobby.members.filter((member) => member.connected).length
    if (connected >= MAX_PLAYERS) return { ok: false, error: 'That lobby is full (10 players).' }
    this.disconnect(playerId)
    const used = new Set(lobby.members.map((member) => member.color))
    const color = PLAYER_COLORS.find((swatch) => !used.has(swatch)) ?? PLAYER_COLORS[lobby.members.length % PLAYER_COLORS.length]
    lobby.members.push({ id: playerId, name: normalizeName(name), color, connected: true })
    this.byPlayer.set(playerId, lobby.code)
    return { ok: true, lobby }
  }

  setFillBots(playerId: string, fill: boolean): LobbyResult {
    const lobby = this.lobbyOf(playerId)
    if (!lobby) return { ok: false, error: 'You are not in a lobby.' }
    if (lobby.hostId !== playerId) return { ok: false, error: 'Only the host can change that.' }
    if (lobby.phase !== 'lobby') return { ok: false, error: 'The match has already started.' }
    lobby.fillBots = fill
    return { ok: true, lobby }
  }

  start(playerId: string): StartResult {
    const lobby = this.lobbyOf(playerId)
    if (!lobby) return { ok: false, error: 'You are not in a lobby.' }
    if (lobby.hostId !== playerId) return { ok: false, error: 'Only the host can start.' }
    if (lobby.phase !== 'lobby') return { ok: false, error: 'The match has already started.' }
    const seats = seatsForLobby(lobby)
    if (seats.length === 0) return { ok: false, error: 'Nobody is here.' }
    lobby.phase = 'playing'
    return { ok: true, lobby, seats }
  }

  markEnded(code: string): void {
    const lobby = this.lobbies.get(code)
    if (lobby && lobby.phase === 'playing') lobby.phase = 'ended'
  }

  rematch(playerId: string): StartResult {
    const lobby = this.lobbyOf(playerId)
    if (!lobby) return { ok: false, error: 'You are not in a lobby.' }
    if (lobby.hostId !== playerId) return { ok: false, error: 'Only the host can rematch.' }
    if (lobby.phase !== 'ended') return { ok: false, error: 'The match is still going.' }
    lobby.members = lobby.members.filter((member) => member.connected)
    if (lobby.members.length === 0) return { ok: false, error: 'Nobody is here.' }
    if (!lobby.members.some((member) => member.id === lobby.hostId)) lobby.hostId = lobby.members[0].id
    const seats = seatsForLobby(lobby)
    lobby.phase = 'playing'
    return { ok: true, lobby, seats }
  }

  returnToLobby(playerId: string): LobbyResult {
    const lobby = this.lobbyOf(playerId)
    if (!lobby) return { ok: false, error: 'You are not in a lobby.' }
    if (lobby.hostId !== playerId) return { ok: false, error: 'Only the host can return to the lobby.' }
    if (lobby.phase === 'lobby') return { ok: true, lobby }
    lobby.phase = 'lobby'
    lobby.members = lobby.members.filter((member) => member.connected)
    if (!lobby.members.some((member) => member.id === lobby.hostId) && lobby.members[0]) {
      lobby.hostId = lobby.members[0].id
    }
    return { ok: true, lobby }
  }

  disconnect(playerId: string): DisconnectResult {
    const code = this.byPlayer.get(playerId)
    if (!code) return { lobby: null, inMatch: false }
    this.byPlayer.delete(playerId)
    const lobby = this.lobbies.get(code)
    if (!lobby) return { lobby: null, inMatch: false }
    const inMatch = lobby.phase !== 'lobby'
    if (!inMatch) {
      lobby.members = lobby.members.filter((member) => member.id !== playerId)
      if (lobby.members.length === 0) {
        this.lobbies.delete(code)
        return { lobby: null, inMatch: false }
      }
      if (lobby.hostId === playerId) lobby.hostId = lobby.members[0].id
      return { lobby, inMatch: false }
    }
    const member = lobby.members.find((entry) => entry.id === playerId)
    if (member) member.connected = false
    const connected = lobby.members.filter((entry) => entry.connected)
    if (connected.length === 0) {
      this.lobbies.delete(code)
      for (const entry of lobby.members) this.byPlayer.delete(entry.id)
      return { lobby: null, inMatch: true }
    }
    if (lobby.hostId === playerId) lobby.hostId = connected[0].id
    return { lobby, inMatch: true }
  }
}
