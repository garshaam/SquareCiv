import type { BuildingId } from '../game/buildings'
import { BUILDINGS } from '../game/buildings'
import type { GameEvent } from '../game/types'

export const MAX_PLAYERS = 10

export interface LobbyPlayerView {
  id: string
  name: string
  color: string
  connected: boolean
}

export interface LobbyView {
  code: string
  hostId: string
  phase: 'lobby' | 'playing' | 'ended'
  fillBots: boolean
  maxPlayers: number
  players: LobbyPlayerView[]
}

export interface NetPlayer {
  id: string
  name: string
  color: string
  bot: boolean
  alive: boolean
  departed: boolean
  x: number
  y: number
  dir: number
  queued: number | null
  progress: number
  speed: number
  trail: number[]
  money: number
  kills: number
  deaths: number
  respawnAt: number
  calmUntil: number
  lastDeath: string
}

export interface NetCell {
  i: number
  o: string | null
  b: BuildingId | null
  t: string | null
  e: boolean
  c: Record<string, number>
}

export interface NetSnap {
  kind: 'full' | 'delta'
  seq: number
  base: number
  cols: number
  rows: number
  time: number
  cultureAcc: number
  pulse: number
  winnerId: string | null
  incomes: Record<string, number>
  players: NetPlayer[]
  cells: NetCell[]
  events: GameEvent[]
}

export type ClientMessage =
  | { type: 'create'; name: string }
  | { type: 'join'; name: string; code: string }
  | { type: 'fill'; on: boolean }
  | { type: 'start' }
  | { type: 'dir'; dir: number }
  | { type: 'build'; x: number; y: number; building: string }
  | { type: 'rematch' }
  | { type: 'lobby' }
  | { type: 'leave' }

export type ServerMessage =
  | { type: 'lobby'; you: string; lobby: LobbyView }
  | { type: 'snap'; you: string; hostId: string; room: string; snap: NetSnap }
  | { type: 'error'; message: string }

const BUILDING_IDS = new Set<string>(BUILDINGS.map((building) => building.id))

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

export function parseClientMessage(value: unknown): ClientMessage | null {
  if (!isRecord(value) || typeof value.type !== 'string') return null
  switch (value.type) {
    case 'create':
      return typeof value.name === 'string' ? { type: 'create', name: value.name } : null
    case 'join':
      return typeof value.name === 'string' && typeof value.code === 'string'
        ? { type: 'join', name: value.name, code: value.code }
        : null
    case 'fill':
      return typeof value.on === 'boolean' ? { type: 'fill', on: value.on } : null
    case 'start':
      return { type: 'start' }
    case 'dir':
      return value.dir === 0 || value.dir === 1 || value.dir === 2 || value.dir === 3
        ? { type: 'dir', dir: value.dir }
        : null
    case 'build':
      return Number.isInteger(value.x) &&
        Number.isInteger(value.y) &&
        typeof value.building === 'string' &&
        BUILDING_IDS.has(value.building)
        ? { type: 'build', x: value.x as number, y: value.y as number, building: value.building }
        : null
    case 'rematch':
      return { type: 'rematch' }
    case 'lobby':
      return { type: 'lobby' }
    case 'leave':
      return { type: 'leave' }
    default:
      return null
  }
}
