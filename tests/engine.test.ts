import { describe, expect, it } from 'vitest'
import { BUILDING_STATS } from '../src/config'
import { totalCulture } from '../src/game/culture'
import { BOT_COUNT } from '../src/config'
import {
  Dir,
  advanceCell,
  createGame,
  getCell,
  incomePerSecond,
  queueDirection,
  runCultureTick,
  tryBuild,
  update,
} from '../src/game/engine'

/** Queue `next` before stepping so the turn is adopted on this grid point, after the current cell is entered. */
function step(state: ReturnType<typeof createGame>, next: Dir | null = null): void {
  if (next !== null) queueDirection(state, 'you', next)
  advanceCell(state, 'you')
}

describe('movement', () => {
  it('ignores an instant 180° reversal and still accepts a queued corner', () => {
    const state = createGame({
      cols: 10,
      rows: 10,
      botCount: 0,
      humanStart: { x: 2, y: 2 },
      humanDir: Dir.Right,
      humanTerritory: [
        { x: 2, y: 2 },
        { x: 3, y: 2 },
        { x: 4, y: 2 },
        { x: 5, y: 2 },
        { x: 5, y: 1 },
        { x: 5, y: 0 },
      ],
    })
    step(state, Dir.Left)
    const human = state.players[0]
    expect(human.x).toBe(3)
    expect(human.y).toBe(2)
    expect(human.dir).toBe(Dir.Right)

    step(state, Dir.Up)
    expect(human.x).toBe(4)
    expect(human.dir).toBe(Dir.Up)
    step(state)
    expect(human.x).toBe(4)
    expect(human.y).toBe(1)
  })
})

describe('spawn', () => {
  it('circles inside the home square until the player steers', () => {
    const state = createGame({ seed: 4, botCount: 0 })
    update(state, 8_000)
    const human = state.players[0]
    expect(human.alive).toBe(true)
    expect(human.trail).toHaveLength(0)
    expect(getCell(state, human.x, human.y).owner).toBe('you')
    for (let i = 0; i < 16; i++) advanceCell(state, 'you')
    expect(human.trail).toHaveLength(0)
    expect(getCell(state, human.x, human.y).owner).toBe('you')
  })
})

describe('trail capture integration', () => {
  it('captures the trail and the enclosed squares when a loop closes', () => {
    const state = createGame({
      cols: 12,
      rows: 12,
      botCount: 0,
      humanStart: { x: 5, y: 4 },
      humanDir: Dir.Up,
      humanTerritory: [
        { x: 4, y: 4 },
        { x: 5, y: 4 },
        { x: 4, y: 5 },
        { x: 5, y: 5 },
      ],
    })

    // Moves: U U R R D D D L L, arriving on owned (5,5).
    // Each entry is the direction traveled on that step. The following
    // direction is queued so the turn lands on the grid point just entered.
    const moves = [Dir.Up, Dir.Up, Dir.Right, Dir.Right, Dir.Down, Dir.Down, Dir.Down, Dir.Left, Dir.Left]
    for (let i = 0; i < moves.length; i++) step(state, moves[i + 1] ?? null)

    const human = state.players[0]
    expect(human.alive).toBe(true)
    expect(human.x).toBe(5)
    expect(human.y).toBe(5)
    expect(human.trail).toHaveLength(0)

    for (const [x, y] of [
      [5, 3],
      [5, 2],
      [6, 2],
      [7, 2],
      [7, 3],
      [7, 4],
      [7, 5],
      [6, 5],
      [6, 3],
      [6, 4],
    ] as const) {
      const cell = getCell(state, x, y)
      expect(cell.owner).toBe('you')
      expect(cell.cultures.you).toBe(20)
      expect(cell.trail).toBeNull()
    }

    expect(getCell(state, 8, 3).owner).toBeNull()
    expect(getCell(state, 5, 4).cultures.you).toBe(20)
    expect(getCell(state, 0, 0).owner).toBeNull()
  })

  it('eliminates a player who hits their own trail but keeps culture history', () => {
    const state = createGame({
      cols: 8,
      rows: 8,
      botCount: 0,
      humanStart: { x: 2, y: 2 },
      humanDir: Dir.Right,
      humanTerritory: [{ x: 2, y: 2 }],
    })
    // Travel R R D L U onto the first trail cell.
    const moves = [Dir.Right, Dir.Right, Dir.Down, Dir.Left, Dir.Up]
    for (let i = 0; i < moves.length; i++) step(state, moves[i + 1] ?? null)

    const human = state.players[0]
    expect(human.alive).toBe(false)
    expect(human.trail).toHaveLength(0)
    expect(getCell(state, 2, 2).owner).toBeNull()
    expect(getCell(state, 2, 2).cultures.you).toBe(20)
    expect(getCell(state, 3, 2).trail).toBeNull()
    expect(totalCulture(getCell(state, 2, 2).cultures)).toBe(20)
  })
})

describe('buildings and growth in the simulation', () => {
  it('places a market on owned land and raises income', () => {
    const state = createGame({
      cols: 6,
      rows: 6,
      botCount: 0,
      startingMoney: 100,
      humanStart: { x: 2, y: 2 },
      humanTerritory: [{ x: 2, y: 2 }],
    })
    const before = incomePerSecond(state, 'you')
    const placed = tryBuild(state, 'you', 2, 2, 'market')
    expect(placed).toBe(true)
    expect(getCell(state, 2, 2).building).toBe('market')
    expect(state.players[0].money).toBeCloseTo(100 - BUILDING_STATS.market.cost, 5)
    expect(incomePerSecond(state, 'you')).toBeGreaterThan(before)
    expect(tryBuild(state, 'you', 0, 0, 'shrine')).toBe(false)
  })

  it('runs a seeded match with bots without falling over', () => {
    const state = createGame({ seed: 11 })
    expect(state.players).toHaveLength(1 + BOT_COUNT)
    for (let i = 0; i < 160; i++) update(state, 50)
    const human = state.players[0]
    expect(human.money).toBeGreaterThan(0)
    expect(state.cells.some((cell) => cell.owner === 'you' || cell.cultures.you)).toBe(true)
  })

  it('grows culture on held squares over a culture tick', () => {
    const state = createGame({
      cols: 5,
      rows: 5,
      botCount: 0,
      humanStart: { x: 2, y: 2 },
      humanTerritory: [{ x: 2, y: 2 }],
    })
    expect(getCell(state, 2, 2).cultures.you).toBe(20)
    runCultureTick(state)
    expect(getCell(state, 2, 2).cultures.you).toBe(30)
    expect(getCell(state, 0, 0).owner).toBeNull()
  })
})
