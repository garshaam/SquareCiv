import { BUILDING_STATS } from '../config'

export type BuildingId = 'mint' | 'trading-post' | 'academy' | 'monument' | 'fortress' | 'beacon'

export interface BuildingDef {
  id: BuildingId
  name: string
  hotkey: string
  keyLabel: string
  blurb: string
}

/** 3×2 grid: R T Y / F G H. None of these are movement keys. */
export const BUILDINGS: readonly BuildingDef[] = [
  { id: 'mint', name: 'Mint', hotkey: 'KeyR', keyLabel: 'R', blurb: 'Gold per second on this tile.' },
  {
    id: 'trading-post',
    name: 'Trading Post',
    hotkey: 'KeyT',
    keyLabel: 'T',
    blurb: 'Gold per second for each adjacent neutral tile.',
  },
  {
    id: 'academy',
    name: 'Academy',
    hotkey: 'KeyY',
    keyLabel: 'Y',
    blurb: `+culture each minute on owned tiles within radius ${BUILDING_STATS.academy.radius}.`,
  },
  {
    id: 'monument',
    name: 'Monument',
    hotkey: 'KeyF',
    keyLabel: 'F',
    blurb: `Converts foreign culture on owned tiles within radius ${BUILDING_STATS.monument.radius}.`,
  },
  {
    id: 'fortress',
    name: 'Fortress',
    hotkey: 'KeyG',
    keyLabel: 'G',
    blurb: `+speed on your land. Cap +${Math.round(BUILDING_STATS.maxSpeedBonus * 100)}%.`,
  },
  { id: 'beacon', name: 'Beacon', hotkey: 'KeyH', keyLabel: 'H', blurb: 'Gold per tile when a loop closes.' },
]

const BY_HOTKEY = new Map(BUILDINGS.map((building) => [building.hotkey, building.id]))

export function buildingForHotkey(code: string): BuildingId | null {
  return BY_HOTKEY.get(code) ?? null
}

export function buildingDef(id: BuildingId): BuildingDef {
  const found = BUILDINGS.find((building) => building.id === id)
  if (!found) throw new Error(`Unknown building ${id}`)
  return found
}

const STAT_KEY = {
  mint: 'mint',
  'trading-post': 'tradingPost',
  academy: 'academy',
  monument: 'monument',
  fortress: 'fortress',
  beacon: 'beacon',
} as const

export function buildingCost(id: BuildingId): number {
  return BUILDING_STATS[STAT_KEY[id]].cost
}

export interface PlaceSuccess {
  ok: true
  money: number
  building: BuildingId
}

export interface PlaceFailure {
  ok: false
  reason: 'not-owner' | 'cant-afford' | 'occupied' | 'unknown'
}

export function placeBuilding(args: {
  tileOwner: string | null
  playerId: string
  money: number
  buildingId: BuildingId
  currentBuilding: BuildingId | null
  allowReplace?: boolean
}): PlaceSuccess | PlaceFailure {
  if (args.tileOwner !== args.playerId) return { ok: false, reason: 'not-owner' }
  if (args.currentBuilding && args.allowReplace !== true) return { ok: false, reason: 'occupied' }
  const cost = buildingCost(args.buildingId)
  if (args.money < cost) return { ok: false, reason: 'cant-afford' }
  return { ok: true, money: args.money - cost, building: args.buildingId }
}

export interface EffectPreview {
  scaledNumber: number
  baseLabel: string
  scaledLabel: string
}

function pctText(culturePct: number): string {
  const rounded = Math.round(culturePct * 10) / 10
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)
}

function num(value: number, digits = 2): string {
  const rounded = Math.round(value * 10 ** digits) / 10 ** digits
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(digits).replace(/0+$/, '').replace(/\.$/, '')
}

/** Primary magnitude at this culture. 100% culture returns the configured base. */
export function previewEffect(id: BuildingId, culturePct: number): EffectPreview {
  const scale = culturePct / 100
  const at = pctText(culturePct)
  switch (id) {
    case 'mint': {
      const scaledNumber = BUILDING_STATS.mint.perSecond * scale
      return {
        scaledNumber,
        baseLabel: `+${num(BUILDING_STATS.mint.perSecond)} gold/s at 100% culture`,
        scaledLabel: `+${num(scaledNumber)} gold/s at ${at}% culture`,
      }
    }
    case 'trading-post': {
      const scaledNumber = BUILDING_STATS.tradingPost.perNeutral * scale
      return {
        scaledNumber,
        baseLabel: `+${num(BUILDING_STATS.tradingPost.perNeutral)} gold/s per adjacent neutral tile at 100% culture`,
        scaledLabel: `+${num(scaledNumber)} gold/s per adjacent neutral tile at ${at}% culture`,
      }
    }
    case 'academy': {
      const scaledNumber = BUILDING_STATS.academy.spread * scale
      return {
        scaledNumber,
        baseLabel: `+${num(BUILDING_STATS.academy.spread, 0)} culture/min on owned tiles in radius ${BUILDING_STATS.academy.radius} at 100% culture`,
        scaledLabel: `+${num(scaledNumber)} culture/min in radius ${BUILDING_STATS.academy.radius} at ${at}% culture`,
      }
    }
    case 'monument': {
      const scaledNumber = BUILDING_STATS.monument.convert * scale
      return {
        scaledNumber,
        baseLabel: `Convert ${num(BUILDING_STATS.monument.convert, 0)} foreign culture/min in radius ${BUILDING_STATS.monument.radius} at 100% culture`,
        scaledLabel: `Convert ${num(scaledNumber)}/min in radius ${BUILDING_STATS.monument.radius} at ${at}% culture`,
      }
    }
    case 'fortress': {
      const scaledNumber = BUILDING_STATS.fortress.speedBonus * scale
      return {
        scaledNumber,
        baseLabel: `+${num(BUILDING_STATS.fortress.speedBonus * 100, 0)}% speed on your land at 100% culture`,
        scaledLabel: `+${num(scaledNumber * 100, 0)}% speed on your land at ${at}% culture`,
      }
    }
    case 'beacon': {
      const scaledNumber = BUILDING_STATS.beacon.goldPerTile * scale
      return {
        scaledNumber,
        baseLabel: `+${num(BUILDING_STATS.beacon.goldPerTile)} gold per captured tile at 100% culture`,
        scaledLabel: `+${num(scaledNumber)} gold per captured tile at ${at}% culture`,
      }
    }
  }
}

export function speedMultiplier(onTerritory: boolean, fortressCultures: readonly number[]): number {
  if (!onTerritory) return 1
  let bonus = 0
  for (const culture of fortressCultures) bonus += BUILDING_STATS.fortress.speedBonus * (culture / 100)
  return 1 + Math.min(BUILDING_STATS.maxSpeedBonus, Math.max(0, bonus))
}

export function formatSpeedPercent(multiplier: number): string {
  const pct = Math.round(multiplier * 100)
  const capped = multiplier >= 1 + BUILDING_STATS.maxSpeedBonus - 1e-9
  return capped ? `${pct}% speed (capped)` : `${pct}% speed`
}

export function captureBonusGold(beaconCultures: readonly number[], tilesCaptured: number): number {
  let perTile = 0
  for (const culture of beaconCultures) perTile += BUILDING_STATS.beacon.goldPerTile * (culture / 100)
  return perTile * tilesCaptured
}

export function chooseBotBuilding(money: number, avgCulture: number, rng: () => number): BuildingId | null {
  const affordable = BUILDINGS.filter((building) => buildingCost(building.id) <= money)
  if (affordable.length === 0) return null
  const prefer: BuildingId[] =
    avgCulture < 38
      ? ['academy', 'monument', 'mint', 'trading-post']
      : ['mint', 'trading-post', 'fortress', 'beacon', 'academy']
  const weighted = affordable.filter((building) => prefer.includes(building.id))
  const pool = weighted.length > 0 ? weighted : affordable
  return pool[Math.floor(rng() * pool.length)].id
}
