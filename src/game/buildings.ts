import { BUILDING_STATS } from '../config'

export type BuildingId = 'mint' | 'trading-post' | 'fortress' | 'base' | 'camp' | 'beacon'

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
    id: 'fortress',
    name: 'Fortress',
    hotkey: 'KeyY',
    keyLabel: 'Y',
    blurb: 'Slows enemies on your land within 3 tiles. Each one multiplies their speed, down to a minimum.',
  },
  {
    id: 'base',
    name: 'Base',
    hotkey: 'KeyF',
    keyLabel: 'F',
    blurb: 'Speeds you up on your own land. Stronger when its culture is high.',
  },
  {
    id: 'camp',
    name: 'Camp',
    hotkey: 'KeyG',
    keyLabel: 'G',
    blurb: 'Speeds you up off your land. Stronger when this tile has less of your culture.',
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
  fortress: 'fortress',
  base: 'base',
  camp: 'camp',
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
  /** Effect at 0% culture on the building's tile. */
  atZero: string
  /** Effect at 100% culture on the building's tile. */
  atFull: string
  /** Effect at the culture passed to previewEffect. */
  atCulture: string
}

function num(value: number, digits = 2): string {
  const rounded = Math.round(value * 10 ** digits) / 10 ** digits
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(digits).replace(/0+$/, '').replace(/\.$/, '')
}

function rising(culturePct: number): number {
  return culturePct / 100
}

/** Camp strength. 0% culture is the full bonus. 100% culture is nothing. */
function falling(culturePct: number): number {
  return Math.max(0, (100 - culturePct) / 100)
}

/** Primary magnitude at this culture. */
export function previewEffect(id: BuildingId, culturePct: number): EffectPreview {
  const scale = rising(culturePct)
  switch (id) {
    case 'mint': {
      const full = BUILDING_STATS.mint.perSecond
      const scaledNumber = full * scale
      return {
        scaledNumber,
        atZero: `${num(0)} gold per second`,
        atFull: `${num(full)} gold per second`,
        atCulture: `${num(scaledNumber)} gold per second`,
      }
    }
    case 'trading-post': {
      const full = BUILDING_STATS.tradingPost.rates[3] ?? 0
      const scaledNumber = full * scale
      return {
        scaledNumber,
        atZero: `${num(0, 0)} gold per second with 3 neutral neighbors`,
        atFull: `${num(full, 0)} gold per second with 3 neutral neighbors`,
        atCulture: `${num(scaledNumber)} gold per second with 3 neutral neighbors`,
      }
    }
    case 'fortress': {
      const label = `Enemies on your land within ${BUILDING_STATS.fortress.radius} tiles move at ${num(BUILDING_STATS.fortress.speedFactor * 100, 0)}% speed for each fortress, down to ${num(BUILDING_STATS.fortress.minSpeed * 100, 0)}%`
      return {
        scaledNumber: BUILDING_STATS.fortress.speedFactor,
        atZero: label,
        atFull: label,
        atCulture: label,
      }
    }
    case 'base': {
      const full = BUILDING_STATS.base.speedBonus * 100
      const scaledNumber = BUILDING_STATS.base.speedBonus * scale
      return {
        scaledNumber,
        atZero: `${num(0, 0)}% faster on your land`,
        atFull: `${num(full, 0)}% faster on your land`,
        atCulture: `${num(scaledNumber * 100, 0)}% faster on your land`,
      }
    }
    case 'camp': {
      const full = BUILDING_STATS.camp.speedBonus * 100
      const scaledNumber = BUILDING_STATS.camp.speedBonus * falling(culturePct)
      return {
        scaledNumber,
        atZero: `${num(full, 0)}% faster off your land`,
        atFull: `${num(0, 0)}% faster off your land`,
        atCulture: `${num(scaledNumber * 100, 0)}% faster off your land`,
      }
    }
    case 'beacon': {
      const full = BUILDING_STATS.beacon.goldPerTile
      const scaledNumber = full * scale
      return {
        scaledNumber,
        atZero: `${num(0)} gold per captured tile`,
        atFull: `${num(full)} gold per captured tile`,
        atCulture: `${num(scaledNumber)} gold per captured tile`,
      }
    }
  }
}

/** Speed from your bases on your land, or your camps off it. Camps fade as culture rises. */
export function speedMultiplier(
  onOwnLand: boolean,
  baseCultures: readonly number[],
  campCultures: readonly number[] = [],
): number {
  const cultures = onOwnLand ? baseCultures : campCultures
  const rate = onOwnLand ? BUILDING_STATS.base.speedBonus : BUILDING_STATS.camp.speedBonus
  let bonus = 0
  for (const culture of cultures) bonus += rate * (onOwnLand ? rising(culture) : falling(culture))
  return 1 + Math.min(BUILDING_STATS.maxSpeedBonus, Math.max(0, bonus))
}

/**
 * Enemy speed while they stand on your land, from how many of your fortresses
 * reach that tile. Zero fortresses leaves speed unchanged.
 */
export function fortressSlow(count: number): number {
  if (count <= 0) return 1
  const slowed = BUILDING_STATS.fortress.speedFactor ** count
  return Math.max(BUILDING_STATS.fortress.minSpeed, slowed)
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
      ? ['camp', 'trading-post', 'mint']
      : ['mint', 'trading-post', 'base', 'beacon', 'fortress']
  const weighted = affordable.filter((building) => prefer.includes(building.id))
  const pool = weighted.length > 0 ? weighted : affordable
  return pool[Math.floor(rng() * pool.length)].id
}
