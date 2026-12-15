import type { CultureMap } from './culture'
import type { Dir } from './direction'
import type { BuildingId } from './buildings'

export interface BotBrain {
  mode: 'wander' | 'raid' | 'home'
  stage: number
  left: number
  side: number
  turn: 1 | -1
  cooldown: number
  panic: number
  aggressive: boolean
  lastBuild: number
}

export interface Cell {
  owner: string | null
  cultures: CultureMap
  building: BuildingId | null
  trail: string | null
  /** True after any player has owned this square. Survives death. */
  everOwned: boolean
}

export interface Player {
  id: string
  name: string
  color: string
  bot: boolean
  alive: boolean
  x: number
  y: number
  dir: Dir
  queued: Dir | null
  progress: number
  speed: number
  trail: { x: number; y: number }[]
  money: number
  kills: number
  deaths: number
  respawnAt: number
  /** While the clock is below this, spawn speed is reduced. */
  calmUntil: number
  lastDeath: string
  /** Disconnected. Dead, and will not respawn. */
  departed: boolean
  brain: BotBrain
}

export interface GameEvent {
  type: 'death' | 'capture' | 'build' | 'respawn' | 'eliminate'
  playerId: string
  text: string
}

export interface GameState {
  cols: number
  rows: number
  cells: Cell[]
  players: Player[]
  humanId: string
  time: number
  cultureAcc: number
  pulse: number
  rng: () => number
  events: GameEvent[]
  incomes: Record<string, number>
  /** Set when one player remains and nobody else has a legal spawn. */
  winnerId: string | null
}
