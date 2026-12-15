import { describe, expect, it } from 'vitest'
import {
  CULTURE_INCREMENT_PCT,
  CULTURE_TICK_INTERVAL_MS,
  INITIAL_CONQUEST_CULTURE_PCT,
} from '../src/config'
import {
  addCulture,
  applyCultureGrowth,
  conquerSquare,
  takeOwnership,
  convertCulture,
  totalCulture,
  type CultureCell,
} from '../src/game/culture'

function sumIsCoherent(cultures: Record<string, number>): void {
  const total = totalCulture(cultures)
  expect(total).toBeGreaterThanOrEqual(0)
  expect(total).toBeLessThanOrEqual(100)
  for (const value of Object.values(cultures)) {
    expect(value).toBeGreaterThan(0)
    expect(value).toBeLessThanOrEqual(100)
  }
}

describe('culture constants', () => {
  it('uses the specified defaults', () => {
    expect(INITIAL_CONQUEST_CULTURE_PCT).toBe(20)
    expect(CULTURE_INCREMENT_PCT).toBe(10)
    expect(CULTURE_TICK_INTERVAL_MS).toBe(60_000)
  })
})

describe('takeOwnership', () => {
  it('grants the initial culture only the first time a square is ever owned', () => {
    const first = takeOwnership({}, 'A', false)
    expect(first.everOwned).toBe(true)
    expect(first.cultures).toEqual({ A: INITIAL_CONQUEST_CULTURE_PCT })
    expect(conquerSquare({}, 'A')).toEqual({ A: INITIAL_CONQUEST_CULTURE_PCT })
  })

  it('leaves existing percents unchanged when the square was owned before', () => {
    const history = { A: 20, B: 10 }
    const next = takeOwnership(history, 'C', true)
    expect(next.everOwned).toBe(true)
    expect(next.cultures).toEqual(history)
    expect(next.cultures.C).toBeUndefined()
  })

  it('does not invent culture for the new owner on recapture', () => {
    const next = takeOwnership({ A: 100 }, 'B', true)
    expect(next.cultures).toEqual({ A: 100 })
    expect(next.cultures.B).toBeUndefined()
  })

  it('grows a recaptured owner from zero on the normal tick', () => {
    const claimed = takeOwnership({ A: 40 }, 'B', true)
    const cells = [{ owner: 'B', cultures: claimed.cultures, building: null }]
    applyCultureGrowth(cells, 1)
    expect(cells[0].cultures.B).toBe(10)
    expect(cells[0].cultures.A).toBe(40)
    expect(totalCulture(cells[0].cultures)).toBe(50)
  })
})

describe('addCulture', () => {
  it('grows the holder by the culture increment while they are alone', () => {
    const next = addCulture({ A: 20 }, 'A', CULTURE_INCREMENT_PCT)
    expect(next).toEqual({ A: 30 })
  })

  it('leaves other cultures untouched when the new total fits', () => {
    const next = addCulture({ A: 20, B: 10 }, 'A', 10)
    expect(next).toEqual({ A: 30, B: 10 })
    sumIsCoherent(next)
  })

  it('caps the holder at 100% and removes the remainder from others', () => {
    const next = addCulture({ A: 95, B: 5 }, 'A', 10)
    expect(next.A).toBe(100)
    expect(next.B).toBeUndefined()
    expect(totalCulture(next)).toBe(100)
  })

  it('shrinks non-growing cultures proportionally at the cap', () => {
    const next = addCulture({ A: 50, B: 30, C: 20 }, 'A', 15)
    expect(next.A).toBe(65)
    expect(next.B).toBe(21)
    expect(next.C).toBe(14)
    expect(totalCulture(next)).toBe(100)
  })

  it('stays inside 0–100% across repeated growth and a single first claim', () => {
    let everOwned = false
    let cultures: Record<string, number> = {}
    const ids = ['A', 'B', 'C']
    for (let i = 0; i < 60; i++) {
      const id = ids[i % ids.length]
      if (i % 5 === 0) {
        const claimed = takeOwnership(cultures, id, everOwned)
        cultures = claimed.cultures
        everOwned = claimed.everOwned
      } else {
        cultures = addCulture(cultures, id, 7)
      }
      sumIsCoherent(cultures)
    }
    expect(everOwned).toBe(true)
  })
})

describe('convertCulture', () => {
  it('moves culture from others onto the holder without changing the total', () => {
    const next = convertCulture({ A: 40, B: 60 }, 'A', 10)
    expect(next.A).toBe(50)
    expect(next.B).toBe(50)
    expect(totalCulture(next)).toBe(100)
  })

  it('converts proportionally from every other culture', () => {
    const next = convertCulture({ A: 40, B: 30, C: 30 }, 'A', 10)
    expect(next.A).toBe(50)
    expect(next.B).toBe(25)
    expect(next.C).toBe(25)
  })

  it('cannot convert more than the foreign culture that exists', () => {
    const next = convertCulture({ A: 90, B: 4 }, 'A', 10)
    expect(next.A).toBe(94)
    expect(next.B).toBeUndefined()
    expect(totalCulture(next)).toBe(94)
  })
})

describe('applyCultureGrowth', () => {
  it('adds the base increment on owned squares only', () => {
    const cells: CultureCell[] = [
      { owner: 'A', cultures: { A: 20 }, building: null },
      { owner: null, cultures: { B: 40 }, building: null },
    ]
    applyCultureGrowth(cells, 2)
    expect(cells[0].cultures).toEqual({ A: 30 })
    expect(cells[1].cultures).toEqual({ B: 40 })
  })

  it('spreads academy culture across radius 2 and stops at radius 3', () => {
    const cells: CultureCell[] = Array.from({ length: 20 }, () => ({
      owner: null as string | null,
      cultures: {},
      building: null as string | null,
    }))
    const at = (x: number, y: number) => cells[y * 5 + x]
    at(2, 0).owner = 'A'
    at(2, 0).cultures = { A: 50 }
    at(2, 0).building = 'academy'
    for (const [x, y] of [
      [2, 1],
      [2, 2],
      [2, 3],
      [0, 0],
    ] as const) {
      at(x, y).owner = 'A'
      at(x, y).cultures = { A: 10 }
    }
    applyCultureGrowth(cells, 5)
    expect(at(2, 0).cultures.A).toBe(60)
    expect(at(2, 1).cultures.A).toBe(28)
    expect(at(2, 2).cultures.A).toBe(28)
    expect(at(0, 0).cultures.A).toBe(28)
    expect(at(2, 3).cultures.A).toBe(20)
  })

  it('converts foreign culture on owned tiles inside the monument radius', () => {
    const cells: CultureCell[] = Array.from({ length: 21 }, () => ({
      owner: null as string | null,
      cultures: {},
      building: null as string | null,
    }))
    const at = (x: number, y: number) => cells[y * 7 + x]
    at(2, 1).owner = 'A'
    at(2, 1).cultures = { A: 40, B: 60 }
    at(2, 1).building = 'academy'
    at(2, 0).owner = 'A'
    at(2, 0).cultures = { A: 20, B: 40 }
    at(5, 1).owner = 'A'
    at(5, 1).cultures = { A: 20, B: 40 }
    applyCultureGrowth(cells, 7)

    expect(at(2, 1).cultures.A).toBeCloseTo(60, 5)
    expect(at(2, 1).cultures.B).toBeCloseTo(40, 5)
    expect(at(2, 0).cultures.A).toBeCloseTo(48, 5)
    expect(at(2, 0).cultures.B).toBeCloseTo(30, 5)
    expect(at(5, 1).cultures.A).toBe(30)
    expect(at(5, 1).cultures.B).toBe(40)
  })

  it('applies a full academy aura when the owner has 0% culture on that tile', () => {
    const cells: CultureCell[] = [
      { owner: 'A', cultures: { B: 30 }, building: 'academy' },
      { owner: 'A', cultures: { A: 10, B: 20 }, building: null },
    ]
    applyCultureGrowth(cells, 2)
    expect(cells[0].cultures.A).toBe(20)
    expect(cells[0].cultures.B).toBe(20)
    expect(cells[1].cultures.A).toBe(38)
    expect(cells[1].cultures.B).toBe(10)
  })
})
