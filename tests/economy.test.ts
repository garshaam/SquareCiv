import { describe, expect, it } from 'vitest'
import { incomeByPlayer, type IncomeTile } from '../src/game/economy'

const cfg = {
  baseIncomePerTile: 2,
  mintPerSecond: 4,
  tradingPostRates: [0, 10, 30, 40, 48],
}

function tile(
  x: number,
  y: number,
  owner: string | null,
  culturePct: number,
  building: IncomeTile['building'] = null,
): IncomeTile {
  return { x, y, owner, culturePct, building }
}

describe('income scaling', () => {
  it('scales an empty tile linearly with the controller culture', () => {
    const full = incomeByPlayer([tile(0, 0, 'A', 100)], 1, 1, cfg).A
    const low = incomeByPlayer([tile(0, 0, 'A', 20)], 1, 1, cfg).A
    expect(full).toBeCloseTo(2, 5)
    expect(low).toBeCloseTo(0.4, 5)
    expect(incomeByPlayer([tile(0, 0, null, 0)], 1, 1, cfg).A ?? 0).toBe(0)
    expect(incomeByPlayer([tile(0, 0, 'A', 0, 'mint')], 1, 1, cfg).A).toBe(0)
  })

  it('pays a trading post for each adjacent neutral tile, scaled by culture', () => {
    const tiles = [
      tile(1, 1, 'A', 100, 'trading-post'),
      tile(2, 1, 'A', 100),
      tile(1, 2, 'B', 100),
    ]
    const at100 = incomeByPlayer(tiles, 3, 3, cfg).A
    const lowTiles = [{ ...tiles[0], culturePct: 20 }, tiles[1], tiles[2]]
    const at20 = incomeByPlayer(lowTiles, 3, 3, cfg).A
    // (1,1) has two in-bounds neighbors missing from the list, so they are neutral.
    // 100%: base 2 + rate[2] 30, plus the other owned tile's base 2.
    expect(at100).toBeCloseTo(2 + 30 + 2, 5)
    // 20%: base 0.4 + 6, plus the other owned tile's base 2.
    expect(at20).toBeCloseTo(0.4 + 6 + 2, 5)
    expect(incomeByPlayer([tile(0, 0, 'A', 100, 'trading-post')], 1, 1, cfg).A).toBeCloseTo(2, 5)
  })

  it('adds flat mint income scaled by culture and ignores other players', () => {
    const incomes = incomeByPlayer(
      [tile(0, 0, 'A', 50, 'mint'), tile(1, 0, 'B', 100, 'mint')],
      2,
      1,
      cfg,
    )
    expect(incomes.A).toBeCloseTo(1 + 2, 5)
    expect(incomes.B).toBeCloseTo(2 + 4, 5)
  })

  it('does not pay a neighbor just for standing next to a mint', () => {
    const tiles = [tile(0, 0, 'A', 100, 'mint'), tile(1, 0, 'A', 100), tile(0, 1, 'B', 100)]
    const incomes = incomeByPlayer(tiles, 3, 2, cfg)
    expect(incomes.A).toBeCloseTo(2 + 4 + 2, 5)
    expect(incomes.B).toBeCloseTo(2, 5)
  })
})
