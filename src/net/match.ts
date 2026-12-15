import type { BuildingId } from '../game/buildings'
import { Dir, type Dir as DirValue } from '../game/direction'
import {
  createMatch,
  departPlayer,
  queueDirection,
  tryBuild,
  update,
  type GameState,
  type MatchSeat,
} from '../game/engine'
import type { Cell } from '../game/types'
import type { NetSnap } from './protocol'
import { cellSignature, encodeCell, encodePlayer } from './snapshot'

const PRISTINE = '|||0|'

export class AuthoritativeMatch {
  readonly state: GameState
  private seq = 0
  private readonly signatures: string[]

  constructor(options: { seats: readonly MatchSeat[]; seed?: number; cols?: number; rows?: number }) {
    this.state = createMatch(options)
    this.signatures = this.state.cells.map((cell) => cellSignature(cell))
  }

  direction(playerId: string, dir: DirValue): void {
    if (dir !== Dir.Up && dir !== Dir.Right && dir !== Dir.Down && dir !== Dir.Left) return
    queueDirection(this.state, playerId, dir)
  }

  build(playerId: string, x: number, y: number, building: BuildingId): boolean {
    return tryBuild(this.state, playerId, x, y, building)
  }

  abandon(playerId: string): void {
    departPlayer(this.state, playerId)
  }

  step(dt: number): void {
    update(this.state, dt)
  }

  snapshot(forceFull = false): NetSnap {
    this.seq += 1
    const full = forceFull || this.seq === 1 || this.seq % 40 === 0
    const cells = []
    for (let i = 0; i < this.state.cells.length; i++) {
      const cell = this.state.cells[i] as Cell
      const signature = cellSignature(cell)
      if (!full && signature === this.signatures[i]) continue
      this.signatures[i] = signature
      if (full && signature === PRISTINE) continue
      cells.push(encodeCell(i, cell))
    }
    const events = this.state.events.splice(0, this.state.events.length)
    return {
      kind: full ? 'full' : 'delta',
      seq: this.seq,
      base: this.seq - 1,
      cols: this.state.cols,
      rows: this.state.rows,
      time: this.state.time,
      cultureAcc: this.state.cultureAcc,
      pulse: this.state.pulse,
      winnerId: this.state.winnerId,
      incomes: { ...this.state.incomes },
      players: this.state.players.map(encodePlayer),
      cells,
      events,
    }
  }
}
