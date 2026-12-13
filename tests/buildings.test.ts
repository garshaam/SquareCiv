import { describe, expect, it } from 'vitest'
import { BUILDING_STATS } from '../src/config'
import {
  BUILDINGS,
  buildingForHotkey,
  captureBonusGold,
  formatSpeedPercent,
  placeBuilding,
  previewEffect,
  speedMultiplier,
} from '../src/game/buildings'

describe('building catalog', () => {
  it('uses a 3×2 hotkey grid and stays off WASD', () => {
    expect(BUILDINGS).toHaveLength(6)
    expect(BUILDINGS.map((b) => b.keyLabel).join('')).toBe('RTYFGH')
    expect(BUILDINGS.map((b) => b.id)).toEqual([
      'mint',
      'trading-post',
      'academy',
      'monument',
      'fortress',
      'beacon',
    ])
    const codes = new Set(BUILDINGS.map((b) => b.hotkey))
    for (const move of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) {
      expect(codes.has(move)).toBe(false)
    }
    expect(buildingForHotkey('KeyR')).toBe('mint')
    expect(buildingForHotkey('KeyT')).toBe('trading-post')
    expect(buildingForHotkey('KeyY')).toBe('academy')
    expect(buildingForHotkey('KeyH')).toBe('beacon')
    expect(buildingForHotkey('KeyW')).toBeNull()
    expect(buildingForHotkey('KeyV')).toBeNull()
  })

  it('charges 10× the previous prices, with a premium on the wider auras', () => {
    expect(BUILDING_STATS.mint.cost).toBe(550)
    expect(BUILDING_STATS.tradingPost.cost).toBe(650)
    expect(BUILDING_STATS.fortress.cost).toBe(700)
    expect(BUILDING_STATS.beacon.cost).toBe(400)
    expect(BUILDING_STATS.academy.cost).toBeGreaterThan(110 * 10)
    expect(BUILDING_STATS.monument.cost).toBeGreaterThan(130 * 10)
    expect(BUILDING_STATS.academy.radius).toBe(2)
    expect(BUILDING_STATS.monument.radius).toBe(2)
  })
})

describe('placeBuilding', () => {
  it('builds on an owned empty tile and deducts the cost', () => {
    const cost = BUILDING_STATS.mint.cost
    const result = placeBuilding({
      tileOwner: 'A',
      playerId: 'A',
      money: 1000,
      buildingId: 'mint',
      currentBuilding: null,
    })
    expect(result).toEqual({ ok: true, money: 1000 - cost, building: 'mint' })
  })

  it('rejects tiles the player does not control', () => {
    const result = placeBuilding({
      tileOwner: 'B',
      playerId: 'A',
      money: 5000,
      buildingId: 'beacon',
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
      money: 5000,
      buildingId: 'beacon',
      currentBuilding: 'mint',
      allowReplace: false,
    })
    expect(denied).toEqual({ ok: false, reason: 'occupied' })

    const allowed = placeBuilding({
      tileOwner: 'A',
      playerId: 'A',
      money: 5000,
      buildingId: 'beacon',
      currentBuilding: 'mint',
      allowReplace: true,
    })
    expect(allowed.ok).toBe(true)
    if (allowed.ok) {
      expect(allowed.building).toBe('beacon')
      expect(allowed.money).toBe(5000 - BUILDING_STATS.beacon.cost)
    }
  })
})

describe('culture-scaled effects', () => {
  it('scales each building magnitude from 0% to 100% culture', () => {
    expect(previewEffect('mint', 100).scaledNumber).toBeCloseTo(BUILDING_STATS.mint.perSecond, 5)
    expect(previewEffect('mint', 20).scaledNumber).toBeCloseTo(BUILDING_STATS.mint.perSecond * 0.2, 5)
    expect(previewEffect('trading-post', 50).scaledNumber).toBeCloseTo(BUILDING_STATS.tradingPost.perNeutral * 0.5, 5)
    expect(previewEffect('fortress', 0).scaledNumber).toBe(0)
    expect(previewEffect('beacon', 40).scaledNumber).toBeCloseTo(BUILDING_STATS.beacon.goldPerTile * 0.4, 5)
    expect(previewEffect('academy', 100).scaledNumber).toBeCloseTo(BUILDING_STATS.academy.spread, 5)

    const low = previewEffect('academy', 20)
    const high = previewEffect('academy', 100)
    expect(high.scaledNumber).toBeGreaterThan(low.scaledNumber)
    expect(low.scaledLabel).toContain('20%')
    expect(high.baseLabel).toContain('radius 2')
  })

  it('applies fortress speed only on your own land, then caps it', () => {
    expect(speedMultiplier(true, [100])).toBeCloseTo(1 + BUILDING_STATS.fortress.speedBonus, 5)
    expect(speedMultiplier(false, [100])).toBe(1)
    const capped = speedMultiplier(true, [100, 100, 100, 100])
    expect(capped).toBeCloseTo(1 + BUILDING_STATS.maxSpeedBonus, 5)
    expect(formatSpeedPercent(1)).toBe('100% speed')
    expect(formatSpeedPercent(1.2)).toBe('120% speed')
    expect(formatSpeedPercent(capped)).toBe('150% speed (capped)')
  })

  it('scales capture gold by each beacon culture', () => {
    expect(captureBonusGold([100], 4)).toBeCloseTo(BUILDING_STATS.beacon.goldPerTile * 4, 5)
    expect(captureBonusGold([20], 4)).toBeCloseTo(BUILDING_STATS.beacon.goldPerTile * 0.2 * 4, 5)
    expect(captureBonusGold([], 4)).toBe(0)
  })
})
