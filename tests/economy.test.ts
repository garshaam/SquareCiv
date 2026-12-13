import { describe, expect, it } from 'vitest'
import { incomeByPlayer, type IncomeTile } from '../src/game/economy'

const cfg = {
  baseIncomePerTile: 2,
  marketBonus: 1,
  mintPerSecond: 4,
  guildAura: 0.5,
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
  })

  it('adds a market bonus that itself scales with culture', () => {
    const at100 = incomeByPlayer([tile(0, 0, 'A', 100, 'market')], 1, 1, cfg).A
    const at20 = incomeByPlayer([tile(0, 0, 'A', 20, 'market')], 1, 1, cfg).A
    // base 2 + market (base * 1 * culture)
    expect(at100).toBeCloseTo(4, 5)
    expect(at20).toBeCloseTo(0.48, 5)
    expect(at20 / 0.4).toBeLessThan(at100 / 2)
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

  it('lets a guild pay its aura to adjacent owned tiles, scaled by the guild tile culture', () => {
    const tiles = [
      tile(0, 0, 'A', 100, 'guild'),
      tile(1, 0, 'A', 100),
      tile(2, 0, 'A', 50),
      tile(0, 1, 'B', 100),
    ]
    const incomes = incomeByPlayer(tiles, 3, 2, cfg)
    // Guild tile: base 2, no self aura. Neighbor (1,0): base 2 + 0.5. (2,0) is not adjacent.
    expect(incomes.A).toBeCloseTo(2 + 2.5 + 1, 5)
    expect(incomes.B).toBeCloseTo(2, 5)
  })
})
