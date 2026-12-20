import { describe, expect, it } from 'vitest'
import { BUILDING_STATS } from '../src/config'
import {
  BUILDINGS,
  buildingForHotkey,
  captureBonusGold,
  formatSpeedPercent,
  fortressSlow,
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
      'fortress',
      'base',
      'camp',
      'beacon',
    ])
    const codes = new Set(BUILDINGS.map((b) => b.hotkey))
    for (const move of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) {
      expect(codes.has(move)).toBe(false)
    }
    expect(buildingForHotkey('KeyR')).toBe('mint')
    expect(buildingForHotkey('KeyT')).toBe('trading-post')
    expect(buildingForHotkey('KeyY')).toBe('fortress')
    expect(buildingForHotkey('KeyF')).toBe('base')
    expect(buildingForHotkey('KeyG')).toBe('camp')
    expect(buildingForHotkey('KeyH')).toBe('beacon')
    expect(buildingForHotkey('KeyW')).toBeNull()
    expect(buildingForHotkey('KeyV')).toBeNull()
  })

  it('keeps the priced roster, with the fortress as the expensive buy', () => {
    expect(BUILDING_STATS.mint.cost).toBe(550)
    expect(BUILDING_STATS.tradingPost.cost).toBe(825)
    expect(BUILDING_STATS.base.cost).toBe(700)
    expect(BUILDING_STATS.camp.cost).toBe(800)
    expect(BUILDING_STATS.beacon.cost).toBe(400)
    expect(BUILDING_STATS.fortress.cost).toBe(2000)
    expect(BUILDING_STATS.fortress.radius).toBe(3)
    expect(BUILDING_STATS.fortress.speedFactor).toBe(0.4)
    expect(BUILDING_STATS.fortress.minSpeed).toBe(0.1)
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
      money: BUILDING_STATS.fortress.cost - 1,
      buildingId: 'fortress',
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
    expect(previewEffect('mint', 0).atZero).toBe('0 gold per second')
    expect(previewEffect('mint', 0).atFull).toBe('20 gold per second')
    expect(previewEffect('trading-post', 50).scaledNumber).toBeCloseTo(BUILDING_STATS.tradingPost.rates[3] * 0.5, 5)
    expect(previewEffect('base', 0).scaledNumber).toBe(0)
    expect(previewEffect('base', 100).atFull).toBe('40% faster on your land')
    expect(previewEffect('camp', 0).scaledNumber).toBeCloseTo(BUILDING_STATS.camp.speedBonus, 5)
    expect(previewEffect('camp', 100).scaledNumber).toBe(0)
    expect(previewEffect('camp', 0).atZero).toBe('45% faster off your land')
    expect(previewEffect('camp', 100).atFull).toBe('0% faster off your land')
    expect(previewEffect('beacon', 40).scaledNumber).toBeCloseTo(BUILDING_STATS.beacon.goldPerTile * 0.4, 5)

    const low = previewEffect('fortress', 0)
    const high = previewEffect('fortress', 100)
    expect(low.scaledNumber).toBe(high.scaledNumber)
    expect(low.atZero).toBe(high.atFull)
    expect(low.atZero).toContain('40%')
    expect(low.atZero).toContain('10%')
    for (const building of BUILDINGS) {
      const preview = previewEffect(building.id, 20)
      expect(preview.atZero.length).toBeGreaterThan(0)
      expect(preview.atFull.length).toBeGreaterThan(0)
    }
  })

  it('describes each building in short plain sentences', () => {
    for (const building of BUILDINGS) {
      const sentences = building.blurb.split(/(?<=\.)\s+/).filter(Boolean)
      expect(sentences.length).toBeGreaterThanOrEqual(1)
      expect(sentences.length).toBeLessThanOrEqual(2)
      expect(building.blurb.endsWith('.')).toBe(true)
      expect(building.blurb.length).toBeGreaterThan(40)
      expect(building.blurb).not.toMatch(/3n|\+\d|\/s/)
    }
    expect(BUILDINGS.find((building) => building.id === 'trading-post')?.blurb).toBe(
      'Earns gold for each neutral tile next to it. Best on the frontier.',
    )
    expect(previewEffect('trading-post', 100).atFull).not.toMatch(/3n/)
    expect(previewEffect('mint', 100).atFull.toLowerCase()).toContain('gold per second')
  })

  it('applies base speed on own land and a stronger camp at low culture, then caps', () => {
    expect(speedMultiplier(true, [100], [0])).toBeCloseTo(1 + BUILDING_STATS.base.speedBonus, 5)
    expect(speedMultiplier(true, [0], [0])).toBe(1)
    expect(speedMultiplier(false, [100], [0])).toBeCloseTo(1 + BUILDING_STATS.camp.speedBonus, 5)
    expect(speedMultiplier(false, [0], [100])).toBe(1)
    expect(speedMultiplier(false, [], [20])).toBeGreaterThan(speedMultiplier(false, [], [80]))
    const capped = speedMultiplier(true, [100, 100, 100], [])
    expect(capped).toBeCloseTo(1 + BUILDING_STATS.maxSpeedBonus, 5)
    expect(formatSpeedPercent(1)).toBe('100% speed')
    expect(formatSpeedPercent(capped)).toBe('150% speed (capped)')
  })

  it('multiplies enemy speed by 0.4 per fortress and floors at 10%', () => {
    expect(fortressSlow(0)).toBe(1)
    expect(fortressSlow(1)).toBeCloseTo(0.4, 5)
    expect(fortressSlow(2)).toBeCloseTo(0.16, 5)
    expect(fortressSlow(3)).toBeCloseTo(0.1, 5)
    expect(fortressSlow(6)).toBeCloseTo(0.1, 5)
  })

  it('keeps mint and beacon payback, and steps trading post by open neighbors', () => {
    const culture = 0.25
    const tilesPerSec = 3.5
    const mintPayback = BUILDING_STATS.mint.cost / (BUILDING_STATS.mint.perSecond * culture)
    const beaconPayback =
      BUILDING_STATS.beacon.cost / (BUILDING_STATS.beacon.goldPerTile * culture * tilesPerSec)
    const postPayback = (neighbors: number) =>
      BUILDING_STATS.tradingPost.cost / (BUILDING_STATS.tradingPost.rates[neighbors] * culture)

    expect(mintPayback).toBeCloseTo(110, 5)
    expect(beaconPayback).toBeCloseTo(400 / 1.75, 5)
    expect(BUILDING_STATS.tradingPost.rates[0]).toBe(0)
    expect(postPayback(3)).toBeCloseTo(mintPayback / 2, 5)
    expect(postPayback(2)).toBeCloseTo(mintPayback / 1.5, 5)
    expect(postPayback(1)).toBeCloseTo(150, 5)
    expect(postPayback(1)).toBeGreaterThan(mintPayback)
    expect(postPayback(4)).toBeLessThan(postPayback(3))
  })

  it('scales capture gold by each beacon culture', () => {
    expect(captureBonusGold([100], 4)).toBeCloseTo(BUILDING_STATS.beacon.goldPerTile * 4, 5)
    expect(captureBonusGold([20], 4)).toBeCloseTo(BUILDING_STATS.beacon.goldPerTile * 0.2 * 4, 5)
    expect(captureBonusGold([], 4)).toBe(0)
  })
})
