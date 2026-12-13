import { describe, expect, it } from 'vitest'
import { BUILDING_STATS } from '../src/config'
import {
  BUILDINGS,
  buildingForHotkey,
  captureBonusGold,
  eliminationGold,
  placeBuilding,
  previewEffect,
  speedMultiplier,
} from '../src/game/buildings'

describe('building catalog', () => {
  it('fills a 3×3 hotkey grid without using movement keys', () => {
    expect(BUILDINGS).toHaveLength(9)
    expect(BUILDINGS.map((b) => b.keyLabel).join('')).toBe('RTYFGHVBN')
    const codes = new Set(BUILDINGS.map((b) => b.hotkey))
    for (const move of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) {
      expect(codes.has(move)).toBe(false)
    }
    expect(buildingForHotkey('KeyG')).toBe('academy')
    expect(buildingForHotkey('KeyW')).toBeNull()
  })
})

describe('placeBuilding', () => {
  it('builds on an owned empty tile and deducts the cost', () => {
    const cost = BUILDING_STATS.market.cost
    const result = placeBuilding({
      tileOwner: 'A',
      playerId: 'A',
      money: 100,
      buildingId: 'market',
      currentBuilding: null,
    })
    expect(result).toEqual({ ok: true, money: 100 - cost, building: 'market' })
  })

  it('rejects tiles the player does not control', () => {
    const result = placeBuilding({
      tileOwner: 'B',
      playerId: 'A',
      money: 500,
      buildingId: 'shrine',
      currentBuilding: null,
    })
    expect(result).toEqual({ ok: false, reason: 'not-owner' })
  })

  it('rejects a build the player cannot afford', () => {
    const result = placeBuilding({
      tileOwner: 'A',
      playerId: 'A',
      money: BUILDING_STATS.monument.cost - 1,
      buildingId: 'monument',
      currentBuilding: null,
    })
    expect(result).toEqual({ ok: false, reason: 'cant-afford' })
  })

  it('replaces an existing building only when replacement is allowed', () => {
    const denied = placeBuilding({
      tileOwner: 'A',
      playerId: 'A',
      money: 200,
      buildingId: 'mint',
      currentBuilding: 'market',
      allowReplace: false,
    })
    expect(denied).toEqual({ ok: false, reason: 'occupied' })

    const allowed = placeBuilding({
      tileOwner: 'A',
      playerId: 'A',
      money: 200,
      buildingId: 'mint',
      currentBuilding: 'market',
      allowReplace: true,
    })
    expect(allowed.ok).toBe(true)
    if (allowed.ok) {
      expect(allowed.building).toBe('mint')
      expect(allowed.money).toBe(200 - BUILDING_STATS.mint.cost)
    }
  })
})

describe('culture-scaled effects', () => {
  it('scales each building magnitude from 0% to 100% culture', () => {
    expect(previewEffect('market', 100).scaledNumber).toBeCloseTo(BUILDING_STATS.market.bonus, 5)
    expect(previewEffect('market', 20).scaledNumber).toBeCloseTo(BUILDING_STATS.market.bonus * 0.2, 5)
    expect(previewEffect('shrine', 50).scaledNumber).toBeCloseTo(BUILDING_STATS.shrine.extraCulture * 0.5, 5)
    expect(previewEffect('fortress', 0).scaledNumber).toBe(0)
    expect(previewEffect('beacon', 40).scaledNumber).toBeCloseTo(BUILDING_STATS.beacon.goldPerTile * 0.4, 5)

    const low = previewEffect('academy', 20)
    const high = previewEffect('academy', 100)
    expect(high.scaledNumber).toBeGreaterThan(low.scaledNumber)
    expect(low.scaledLabel).toContain('20%')
    expect(high.baseLabel.length).toBeGreaterThan(0)
  })

  it('applies fortress speed on territory and barracks speed on the trail', () => {
    expect(
      speedMultiplier({ onTerritory: true, fortressCultures: [100], barracksCultures: [100] }),
    ).toBeCloseTo(1 + BUILDING_STATS.fortress.speedBonus, 5)
    expect(
      speedMultiplier({ onTerritory: false, fortressCultures: [100], barracksCultures: [100] }),
    ).toBeCloseTo(1 + BUILDING_STATS.barracks.speedBonus, 5)
    expect(
      speedMultiplier({
        onTerritory: true,
        fortressCultures: [100, 100, 100, 100],
        barracksCultures: [],
      }),
    ).toBeCloseTo(1 + BUILDING_STATS.maxSpeedBonus, 5)
  })

  it('scales elimination gold and capture gold by each building culture', () => {
    expect(eliminationGold([100, 50])).toBeCloseTo(
      BUILDING_STATS.barracks.killGold + BUILDING_STATS.barracks.killGold * 0.5,
      5,
    )
    expect(captureBonusGold([100], 4)).toBeCloseTo(BUILDING_STATS.beacon.goldPerTile * 4, 5)
    expect(captureBonusGold([20], 4)).toBeCloseTo(BUILDING_STATS.beacon.goldPerTile * 0.2 * 4, 5)
    expect(eliminationGold([])).toBe(0)
  })
})
