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

  it('scales shrine, academy, and monument effects by pre-tick culture', () => {
    // cols = 4
    // shrine (80%) | empty | academy (50%) | owned neighbor (10%)
    // monument     | enemy | empty         | empty
    const cells: CultureCell[] = [
      { owner: 'A', cultures: { A: 80 }, building: 'shrine' },
      { owner: null, cultures: {}, building: null },
      { owner: 'A', cultures: { A: 50 }, building: 'academy' },
      { owner: 'A', cultures: { A: 10 }, building: null },
      { owner: 'A', cultures: { A: 40, B: 60 }, building: 'monument' },
      { owner: 'B', cultures: { B: 20 }, building: null },
      { owner: null, cultures: {}, building: null },
      { owner: null, cultures: {}, building: null },
    ]
    applyCultureGrowth(cells, 4)

    // 80 + base 10 + shrine extra 8 (10 * 80%).
    expect(cells[0].cultures.A).toBe(98)
    // Academy grows on its own and does not spread onto itself.
    expect(cells[2].cultures.A).toBe(60)
    // Neighbor gains 10, plus 2 spread from the academy at 50% culture.
    expect(cells[3].cultures.A).toBe(22)
    expect(cells[1].owner).toBeNull()
    expect(cells[1].cultures).toEqual({})
    // Enemy tile grows its own culture and is not converted by A's academy.
    expect(cells[5].cultures).toEqual({ B: 30 })

    // Monument grows first (40+10 against 60 → 50/50), then converts 8 * 40% = 3.2.
    expect(cells[4].cultures.A).toBeCloseTo(53.2, 5)
    expect(cells[4].cultures.B).toBeCloseTo(46.8, 5)
    expect(totalCulture(cells[4].cultures)).toBeCloseTo(100, 5)
  })
})
