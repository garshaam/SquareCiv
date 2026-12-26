import { describe, expect, it } from 'vitest'
import { BUILDING_STATS } from '../src/config'
import { totalCulture } from '../src/game/culture'
import { BOT_COUNT } from '../src/config'
import { RESPAWN_DELAY_MS } from '../src/config'
import { DIR_DELTA, opposite } from '../src/game/direction'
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
import type { Player } from '../src/game/types'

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
  it('starts moving at once in a cardinal direction that stays on the map', () => {
    for (const seed of [1, 2, 4, 7, 11, 19, 42]) {
      const state = createGame({ seed, botCount: 0 })
      const human = state.players[0]
      expect([Dir.Up, Dir.Right, Dir.Down, Dir.Left]).toContain(human.dir)
      const nextX = human.x + DIR_DELTA[human.dir].x
      const nextY = human.y + DIR_DELTA[human.dir].y
      expect(nextX, `seed ${seed}`).toBeGreaterThanOrEqual(0)
      expect(nextY, `seed ${seed}`).toBeGreaterThanOrEqual(0)
      expect(nextX, `seed ${seed}`).toBeLessThan(state.cols)
      expect(nextY, `seed ${seed}`).toBeLessThan(state.rows)

      const startX = human.x
      const startY = human.y
      advanceCell(state, 'you')
      expect(human.alive, `seed ${seed}`).toBe(true)
      expect(human.x !== startX || human.y !== startY, `seed ${seed}`).toBe(true)
    }
  })

  it('does not orbit the home square and leaves a trail after walking out', () => {
    const state = createGame({ seed: 4, botCount: 0 })
    const human = state.players[0]
    const startDir = human.dir
    for (let i = 0; i < 8; i++) advanceCell(state, 'you')
    expect(human.alive).toBe(true)
    expect(human.dir).toBe(startDir)
    expect(human.trail.length).toBeGreaterThan(0)
    expect(getCell(state, human.x, human.y).owner).not.toBe('you')
  })

  it('moves during the opening update without waiting for a steer', () => {
    const state = createGame({ seed: 4, botCount: 0 })
    const human = state.players[0]
    const startX = human.x
    const startY = human.y
    update(state, 800)
    expect(human.alive).toBe(true)
    expect(human.x !== startX || human.y !== startY).toBe(true)
  })

  it('ignores a reverse on the first steer and keeps the spawn heading', () => {
    const state = createGame({ seed: 4, botCount: 0 })
    const human = state.players[0]
    const heading = human.dir
    queueDirection(state, 'you', opposite(heading))
    advanceCell(state, 'you')
    expect(human.alive).toBe(true)
    expect(human.dir).toBe(heading)
  })

  it('never picks a start direction that steps off the map edge', () => {
    for (const seed of [1, 3, 8, 13, 21]) {
      const state = createGame({
        seed,
        cols: 8,
        rows: 8,
        botCount: 0,
        humanStart: { x: 0, y: 3 },
        humanTerritory: [
          { x: 0, y: 3 },
          { x: 1, y: 3 },
        ],
      })
      const human = state.players[0]
      expect(human.dir, `seed ${seed}`).not.toBe(Dir.Left)
      const nextX = human.x + DIR_DELTA[human.dir].x
      const nextY = human.y + DIR_DELTA[human.dir].y
      expect(nextX).toBeGreaterThanOrEqual(0)
      expect(nextY).toBeGreaterThanOrEqual(0)
      expect(nextX).toBeLessThan(state.cols)
      expect(nextY).toBeLessThan(state.rows)
    }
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

function foe(over: Partial<Player> = {}): Player {
  return {
    id: 'foe',
    name: 'Foe',
    color: '#ff5d73',
    bot: false,
    alive: true,
    x: 4,
    y: 1,
    dir: Dir.Left,
    queued: Dir.Left,
    progress: 0,
    speed: 1,
    trail: [],
    money: 50,
    kills: 0,
    deaths: 0,
    respawnAt: 0,
    calmUntil: 0,
    lastDeath: '',
    departed: false,
    brain: {
      mode: 'raid',
      stage: 2,
      left: 0,
      side: 0,
      turn: 1,
      cooldown: 0,
      panic: 8,
      aggressive: true,
      lastBuild: 0,
    },
    ...over,
  }
}

describe('start combat', () => {
  it('lets a newly spawned player cut a trail immediately', () => {
    const state = createGame({
      cols: 8,
      rows: 8,
      botCount: 0,
      humanStart: { x: 1, y: 1 },
      humanDir: Dir.Right,
      humanTerritory: [
        { x: 1, y: 1 },
        { x: 2, y: 1 },
      ],
    })
    state.players.push(foe({ x: 5, y: 5, dir: Dir.Right, queued: Dir.Right }))
    getCell(state, 2, 1).trail = 'foe'
    state.players[1].trail = [{ x: 2, y: 1 }]
    advanceCell(state, 'you')
    expect(state.players[0].alive).toBe(true)
    expect(state.players[1].alive).toBe(false)
    expect(state.players[0].kills).toBe(1)
    expect(getCell(state, 2, 1).trail).toBeNull()
  })
})

describe('head-on collisions', () => {
  function crashState(owner: string | null) {
    const state = createGame({
      cols: 8,
      rows: 8,
      botCount: 0,
      humanStart: { x: 2, y: 2 },
      humanDir: Dir.Right,
      humanTerritory: [
        { x: 2, y: 2 },
        { x: 3, y: 2 },
      ],
    })
    state.players.push(foe({ x: 3, y: 2, dir: Dir.Up, queued: Dir.Up }))
    const crash = getCell(state, 3, 2)
    crash.owner = owner
    if (owner && owner !== 'you') crash.cultures = { [owner]: 20 }
    return state
  }

  it('lets the territory owner survive a head-on crash on their land', () => {
    const state = crashState('you')
    advanceCell(state, 'you')
    expect(state.players[0].alive).toBe(true)
    expect(state.players[1].alive).toBe(false)
    expect(state.players[0].kills).toBe(1)
    expect(state.players[0].x).toBe(3)
    expect(state.players[0].y).toBe(2)
  })

  it('kills the intruder when they crash into the owner on the owner land', () => {
    const state = crashState('foe')
    advanceCell(state, 'you')
    expect(state.players[0].alive).toBe(false)
    expect(state.players[1].alive).toBe(true)
    expect(state.players[1].kills).toBe(1)
  })

  it('kills both players on a head-on crash on neutral land', () => {
    const state = crashState(null)
    advanceCell(state, 'you')
    expect(state.players[0].alive).toBe(false)
    expect(state.players[1].alive).toBe(false)
  })

  it('kills both players on a head-on crash on third-party land', () => {
    const state = crashState('other')
    state.players.push(
      foe({
        id: 'other',
        name: 'Other',
        x: 6,
        y: 6,
        dir: Dir.Up,
        queued: Dir.Up,
      }),
    )
    advanceCell(state, 'you')
    expect(state.players[0].alive).toBe(false)
    expect(state.players[1].alive).toBe(false)
    expect(state.players[2].alive).toBe(true)
  })
})

describe('spawn and victory', () => {
  it('waits when no square is free, then ends once only one player can exist', () => {
    const cells = []
    for (let y = 0; y < 20; y++) {
      for (let x = 0; x < 20; x++) cells.push({ x, y })
    }
    const state = createGame({
      cols: 20,
      rows: 20,
      botCount: 0,
      humanStart: { x: 4, y: 10 },
      humanDir: Dir.Right,
      humanTerritory: cells,
    })
    state.players.push(foe({ x: 0, y: 0, dir: Dir.Left, queued: Dir.Left }))
    advanceCell(state, 'foe')
    expect(state.players[1].alive).toBe(false)
    expect(state.winnerId).toBeNull()
    update(state, RESPAWN_DELAY_MS + 30)
    expect(state.players[1].alive).toBe(false)
    expect(state.winnerId).toBe('you')
  })
})

describe('first capture culture', () => {
  it('gives 20% on a new tile and nothing on a tile that was owned before', () => {
    const state = createGame({
      cols: 8,
      rows: 8,
      botCount: 0,
      humanStart: { x: 2, y: 2 },
      humanDir: Dir.Right,
      humanTerritory: [{ x: 2, y: 2 }],
    })
    const prior = getCell(state, 3, 2)
    prior.everOwned = true
    prior.cultures = { foe: 40 }
    const moves = [Dir.Right, Dir.Down, Dir.Left, Dir.Left, Dir.Up, null]
    for (const next of moves) step(state, next)
    const recaptured = getCell(state, 3, 2)
    const fresh = getCell(state, 4, 2)
    expect(recaptured.owner).toBe('you')
    expect(recaptured.everOwned).toBe(true)
    expect(recaptured.cultures).toEqual({ foe: 40 })
    expect(fresh.owner).toBe('you')
    expect(fresh.cultures.you).toBe(20)
    expect(Number.isFinite(incomePerSecond(state, 'you'))).toBe(true)
    runCultureTick(state)
    expect(getCell(state, 3, 2).cultures.you).toBe(10)
    expect(getCell(state, 3, 2).cultures.foe).toBe(40)
  })
})

describe('buildings and growth in the simulation', () => {
  it('places a mint on owned land and raises income', () => {
    const state = createGame({
      cols: 6,
      rows: 6,
      botCount: 0,
      startingMoney: 1000,
      humanStart: { x: 2, y: 2 },
      humanTerritory: [{ x: 2, y: 2 }],
    })
    const before = incomePerSecond(state, 'you')
    const placed = tryBuild(state, 'you', 2, 2, 'mint')
    expect(placed).toBe(true)
    expect(getCell(state, 2, 2).building).toBe('mint')
    expect(state.players[0].money).toBeCloseTo(1000 - BUILDING_STATS.mint.cost, 5)
    expect(incomePerSecond(state, 'you')).toBeGreaterThan(before)
    expect(tryBuild(state, 'you', 0, 0, 'beacon')).toBe(false)
  })

  it('slows enemies on the owner land inside a fortress radius', () => {
    const state = createGame({
      cols: 12,
      rows: 12,
      botCount: 0,
      humanStart: { x: 1, y: 1 },
      humanDir: Dir.Right,
      humanTerritory: [
        { x: 1, y: 1 },
        { x: 2, y: 2 },
        { x: 3, y: 2 },
        { x: 4, y: 2 },
        { x: 5, y: 2 },
        { x: 8, y: 2 },
        { x: 2, y: 6 },
        { x: 9, y: 8 },
      ],
    })
    getCell(state, 1, 1).building = 'base'
    getCell(state, 2, 2).building = 'fortress'
    getCell(state, 8, 2).building = 'fortress'
    getCell(state, 9, 8).building = 'fortress'
    const enemy = foe({ x: 2, y: 2, queued: null, progress: 0 })
    state.players.push(enemy)

    const speedAt = (x: number, y: number) => {
      enemy.x = x
      enemy.y = y
      enemy.progress = 0
      update(state, 1)
      return enemy.speed
    }

    update(state, 1)
    expect(state.players[0].speed).toBeCloseTo(1 + BUILDING_STATS.base.speedBonus * 0.2, 5)
    expect(speedAt(2, 2)).toBeCloseTo(0.4, 5)
    expect(speedAt(2, 4)).toBeCloseTo(1, 5)
    expect(speedAt(5, 2)).toBeCloseTo(0.16, 5)
    expect(speedAt(2, 6)).toBeCloseTo(1, 5)
    expect(speedAt(9, 9)).toBeCloseTo(1, 5)

    getCell(state, 3, 2).building = 'fortress'
    getCell(state, 4, 2).building = 'fortress'
    expect(speedAt(2, 2)).toBeCloseTo(0.1, 5)

    const camp = getCell(state, 9, 9)
    camp.owner = 'foe'
    camp.building = 'camp'
    camp.cultures = { foe: 0 }
    expect(speedAt(2, 4)).toBeCloseTo(1 + BUILDING_STATS.camp.speedBonus, 5)
    camp.cultures = { foe: 100 }
    expect(speedAt(2, 4)).toBeCloseTo(1, 5)
    expect(speedAt(9, 9)).toBeCloseTo(1, 5)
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
