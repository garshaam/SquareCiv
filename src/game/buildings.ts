import { BUILDING_STATS } from '../config'

export type BuildingId = 'mint' | 'trading-post' | 'academy' | 'fortress' | 'barracks' | 'beacon'

export interface BuildingDef {
  id: BuildingId
  name: string
  hotkey: string
  keyLabel: string
  blurb: string
}

/** 3×2: R T Y / F G H. None of these are movement keys. */
export const BUILDINGS: readonly BuildingDef[] = [
  {
    id: 'mint',
    name: 'Mint',
    hotkey: 'KeyR',
    keyLabel: 'R',
    blurb: 'Earns gold on this tile. The higher its culture, the more it pays.',
  },
  {
    id: 'trading-post',
    name: 'Trading Post',
    hotkey: 'KeyT',
    keyLabel: 'T',
    blurb: 'Earns gold for each neutral tile next to it. Best on the frontier.',
  },
  {
    id: 'academy',
    name: 'Academy',
    hotkey: 'KeyY',
    keyLabel: 'Y',
    blurb: 'Spreads your culture nearby and converts foreign culture. Always at full strength.',
  },
  {
    id: 'fortress',
    name: 'Fortress',
    hotkey: 'KeyF',
    keyLabel: 'F',
    blurb: 'Speeds you up on your own land. Stronger when its culture is high.',
  },
  {
    id: 'barracks',
    name: 'Barracks',
    hotkey: 'KeyG',
    keyLabel: 'G',
    blurb: 'Speeds you up off your land. Stronger when its culture is high.',
  },
  {
    id: 'beacon',
    name: 'Beacon',
    hotkey: 'KeyH',
    keyLabel: 'H',
    blurb: 'Pays extra gold for each tile you capture. Stronger when its culture is high.',
  },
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
  fortress: 'fortress',
  barracks: 'barracks',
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

function num(value: number, digits = 2): string {
  const rounded = Math.round(value * 10 ** digits) / 10 ** digits
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(digits).replace(/0+$/, '').replace(/\.$/, '')
}

/** Primary magnitude at this culture. 100% culture returns the configured base. */
export function previewEffect(id: BuildingId, culturePct: number): EffectPreview {
  const scale = culturePct / 100
  switch (id) {
    case 'mint': {
      const scaledNumber = BUILDING_STATS.mint.perSecond * scale
      return {
        scaledNumber,
        baseLabel: `${num(BUILDING_STATS.mint.perSecond)} gold per second at full culture`,
        scaledLabel: `${num(scaledNumber)} gold per second at this culture`,
      }
    }
    case 'trading-post': {
      const full = BUILDING_STATS.tradingPost.rates[3] ?? 0
      const scaledNumber = full * scale
      return {
        scaledNumber,
        baseLabel: `${num(full, 0)} gold per second with 3 neutral neighbors, at full culture`,
        scaledLabel: `${num(scaledNumber)} gold per second with 3 neutral neighbors`,
      }
    }
    case 'academy': {
      const label = `Adds ${num(BUILDING_STATS.academy.spread, 0)} culture per minute within ${BUILDING_STATS.academy.radius} tiles, and converts ${num(BUILDING_STATS.academy.convert, 0)}, even at 0%`
      return { scaledNumber: BUILDING_STATS.academy.spread, baseLabel: label, scaledLabel: label }
    }
    case 'fortress': {
      const scaledNumber = BUILDING_STATS.fortress.speedBonus * scale
      return {
        scaledNumber,
        baseLabel: `${num(BUILDING_STATS.fortress.speedBonus * 100, 0)}% faster on your land at full culture`,
        scaledLabel: `${num(scaledNumber * 100, 0)}% faster on your land at this culture`,
      }
    }
    case 'barracks': {
      const scaledNumber = BUILDING_STATS.barracks.speedBonus * scale
      return {
        scaledNumber,
        baseLabel: `${num(BUILDING_STATS.barracks.speedBonus * 100, 0)}% faster off your land at full culture`,
        scaledLabel: `${num(scaledNumber * 100, 0)}% faster off your land at this culture`,
      }
    }
    case 'beacon': {
      const scaledNumber = BUILDING_STATS.beacon.goldPerTile * scale
      return {
        scaledNumber,
        baseLabel: `${num(BUILDING_STATS.beacon.goldPerTile)} gold per captured tile at full culture`,
        scaledLabel: `${num(scaledNumber)} gold per captured tile at this culture`,
      }
    }
  }
}

export function speedMultiplier(
  onTerritory: boolean,
  fortressCultures: readonly number[],
  barracksCultures: readonly number[] = [],
): number {
  const cultures = onTerritory ? fortressCultures : barracksCultures
  const rate = onTerritory ? BUILDING_STATS.fortress.speedBonus : BUILDING_STATS.barracks.speedBonus
  let bonus = 0
  for (const culture of cultures) bonus += rate * (culture / 100)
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
      ? ['academy', 'mint', 'trading-post']
      : ['mint', 'trading-post', 'fortress', 'barracks', 'beacon', 'academy']
  const weighted = affordable.filter((building) => prefer.includes(building.id))
  const pool = weighted.length > 0 ? weighted : affordable
  return pool[Math.floor(rng() * pool.length)].id
}
