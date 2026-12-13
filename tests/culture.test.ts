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

describe('conquerSquare', () => {
  it('starts an unconquered square at the initial culture percent', () => {
    const next = conquerSquare({}, 'A')
    expect(next).toEqual({ A: INITIAL_CONQUEST_CULTURE_PCT })
    sumIsCoherent(next)
  })

  it('adds initial culture on reconquest and keeps prior history under the cap', () => {
    const next = conquerSquare({ A: 20, B: 10 }, 'C')
    expect(next.C).toBe(20)
    expect(next.A).toBe(20)
    expect(next.B).toBe(10)
    sumIsCoherent(next)
  })

  it('scales older cultures down when a conquest would pass 100%', () => {
    const next = conquerSquare({ A: 100 }, 'B')
    expect(next.B).toBe(20)
    expect(next.A).toBe(80)
    expect(totalCulture(next)).toBe(100)
  })

  it('preserves the ratio of historical cultures while making room', () => {
    const next = conquerSquare({ A: 50, B: 30, C: 20 }, 'D', 20)
    expect(next.D).toBe(20)
    expect(totalCulture(next)).toBeCloseTo(100, 5)
    expect(next.A / next.B).toBeCloseTo(50 / 30, 5)
    expect(next.B / next.C).toBeCloseTo(30 / 20, 5)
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

  it('stays inside 0–100% across repeated growth and conquest', () => {
    let cultures: Record<string, number> = {}
    const ids = ['A', 'B', 'C']
    for (let i = 0; i < 60; i++) {
      const id = ids[i % ids.length]
      cultures = i % 5 === 0 ? conquerSquare(cultures, id) : addCulture(cultures, id, 7)
      sumIsCoherent(cultures)
    }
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
    expect(at(2, 1).cultures.A).toBe(22)
    expect(at(2, 2).cultures.A).toBe(22)
    expect(at(0, 0).cultures.A).toBe(22)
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
    at(2, 1).building = 'monument'
    at(2, 0).owner = 'A'
    at(2, 0).cultures = { A: 20, B: 40 }
    at(5, 1).owner = 'A'
    at(5, 1).cultures = { A: 20, B: 40 }
    applyCultureGrowth(cells, 7)

    expect(at(2, 1).cultures.A).toBeCloseTo(53.2, 5)
    expect(at(2, 1).cultures.B).toBeCloseTo(46.8, 5)
    expect(at(2, 0).cultures.A).toBeCloseTo(33.2, 5)
    expect(at(2, 0).cultures.B).toBeCloseTo(36.8, 5)
    expect(at(5, 1).cultures.A).toBe(30)
    expect(at(5, 1).cultures.B).toBe(40)
  })
})
