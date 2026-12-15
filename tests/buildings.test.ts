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
      'fortress',
      'barracks',
      'beacon',
    ])
    const codes = new Set(BUILDINGS.map((b) => b.hotkey))
    for (const move of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) {
      expect(codes.has(move)).toBe(false)
    }
    expect(buildingForHotkey('KeyR')).toBe('mint')
    expect(buildingForHotkey('KeyT')).toBe('trading-post')
    expect(buildingForHotkey('KeyY')).toBe('academy')
    expect(buildingForHotkey('KeyF')).toBe('fortress')
    expect(buildingForHotkey('KeyG')).toBe('barracks')
    expect(buildingForHotkey('KeyH')).toBe('beacon')
    expect(buildingForHotkey('KeyW')).toBeNull()
    expect(buildingForHotkey('KeyV')).toBeNull()
  })

  it('charges 10× the previous prices, with a premium on the wider auras', () => {
    expect(BUILDING_STATS.mint.cost).toBe(550)
    expect(BUILDING_STATS.tradingPost.cost).toBe(825)
    expect(BUILDING_STATS.fortress.cost).toBe(700)
    expect(BUILDING_STATS.beacon.cost).toBe(400)
    expect(BUILDING_STATS.academy.cost).toBe(2400)
    expect(BUILDING_STATS.academy.radius).toBe(2)
    expect(BUILDING_STATS.barracks.cost).toBe(800)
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
      money: BUILDING_STATS.academy.cost - 1,
      buildingId: 'academy',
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
    expect(previewEffect('trading-post', 50).scaledNumber).toBeCloseTo(BUILDING_STATS.tradingPost.rates[3] * 0.5, 5)
    expect(previewEffect('fortress', 0).scaledNumber).toBe(0)
    expect(previewEffect('beacon', 40).scaledNumber).toBeCloseTo(BUILDING_STATS.beacon.goldPerTile * 0.4, 5)
    expect(previewEffect('academy', 100).scaledNumber).toBeCloseTo(BUILDING_STATS.academy.spread, 5)

    const low = previewEffect('academy', 0)
    const high = previewEffect('academy', 100)
    expect(low.scaledNumber).toBe(high.scaledNumber)
    expect(low.scaledLabel).toBe(high.baseLabel)
    expect(high.baseLabel.toLowerCase()).toContain('culture')
    expect(high.baseLabel).toContain('even at 0%')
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
    expect(previewEffect('trading-post', 100).baseLabel).not.toMatch(/3n/)
    expect(previewEffect('mint', 100).baseLabel.toLowerCase()).toContain('gold per second')
  })

  it('applies fortress speed on own land and barracks speed off it, then caps', () => {
    expect(speedMultiplier(true, [100], [100])).toBeCloseTo(1 + BUILDING_STATS.fortress.speedBonus, 5)
    expect(speedMultiplier(false, [100], [100])).toBeCloseTo(1 + BUILDING_STATS.barracks.speedBonus, 5)
    const capped = speedMultiplier(true, [100, 100, 100], [])
    expect(capped).toBeCloseTo(1 + BUILDING_STATS.maxSpeedBonus, 5)
    expect(formatSpeedPercent(1)).toBe('100% speed')
    expect(formatSpeedPercent(capped)).toBe('150% speed (capped)')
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
