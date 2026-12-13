import { BUILDING_STATS } from '../config'

export type BuildingId =
  | 'market'
  | 'mint'
  | 'guild'
  | 'shrine'
  | 'academy'
  | 'monument'
  | 'fortress'
  | 'beacon'
  | 'barracks'

export interface BuildingDef {
  id: BuildingId
  name: string
  hotkey: string
  keyLabel: string
  blurb: string
}

/** Row-major 3×3: R T Y / F G H / V B N. Movement keys are intentionally absent. */
export const BUILDINGS: readonly BuildingDef[] = [
  {
    id: 'market',
    name: 'Market',
    hotkey: 'KeyR',
    keyLabel: 'R',
    blurb: 'Multiplies this tile’s own income. Quiet at low culture, strong once the tile is devoted.',
  },
  {
    id: 'mint',
    name: 'Mint',
    hotkey: 'KeyT',
    keyLabel: 'T',
    blurb: 'Strikes a steady stream of gold from this tile, scaled by how deeply you hold it.',
  },
  {
    id: 'guild',
    name: 'Guild',
    hotkey: 'KeyY',
    keyLabel: 'Y',
    blurb: 'Pays each adjacent tile you own. Cluster guilds inside a solid block of land.',
  },
  {
    id: 'shrine',
    name: 'Shrine',
    hotkey: 'KeyF',
    keyLabel: 'F',
    blurb: 'This tile absorbs culture faster every minute. The bonus grows with the culture already here.',
  },
  {
    id: 'academy',
    name: 'Academy',
    hotkey: 'KeyG',
    keyLabel: 'G',
    blurb: 'Each culture tick, pushes your culture into adjacent tiles you own.',
  },
  {
    id: 'monument',
    name: 'Monument',
    hotkey: 'KeyH',
    keyLabel: 'H',
    blurb: 'Converts foreign culture on this tile into yours without raising the total.',
  },
  {
    id: 'fortress',
    name: 'Fortress',
    hotkey: 'KeyV',
    keyLabel: 'V',
    blurb: 'You move faster while standing on your own land. Speed stacks, then caps.',
  },
  {
    id: 'beacon',
    name: 'Beacon',
    hotkey: 'KeyB',
    keyLabel: 'B',
    blurb: 'Pays bonus gold for every tile closed when you complete a loop.',
  },
  {
    id: 'barracks',
    name: 'Barracks',
    hotkey: 'KeyN',
    keyLabel: 'N',
    blurb: 'Faster while trailing, and a gold bounty each time you cut another player.',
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

export function buildingCost(id: BuildingId): number {
  return BUILDING_STATS[id].cost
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
    case 'market': {
      const scaledNumber = BUILDING_STATS.market.bonus * scale
      return {
        scaledNumber,
        baseLabel: `Base at 100% culture: +${num(BUILDING_STATS.market.bonus * 100, 0)}% of this tile's base income`,
        scaledLabel: `At ${at}% culture: +${num(scaledNumber * 100, 0)}% of this tile's base income`,
      }
    }
    case 'mint': {
      const scaledNumber = BUILDING_STATS.mint.perSecond * scale
      return {
        scaledNumber,
        baseLabel: `Base at 100% culture: +${num(BUILDING_STATS.mint.perSecond)} gold/s`,
        scaledLabel: `At ${at}% culture: +${num(scaledNumber)} gold/s`,
      }
    }
    case 'guild': {
      const scaledNumber = BUILDING_STATS.guild.aura * scale
      return {
        scaledNumber,
        baseLabel: `Base at 100% culture: +${num(BUILDING_STATS.guild.aura)} gold/s to each adjacent tile you own`,
        scaledLabel: `At ${at}% culture: +${num(scaledNumber)} gold/s per adjacent tile`,
      }
    }
    case 'shrine': {
      const scaledNumber = BUILDING_STATS.shrine.extraCulture * scale
      return {
        scaledNumber,
        baseLabel: `Base at 100% culture: +${num(BUILDING_STATS.shrine.extraCulture, 0)} extra culture each minute`,
        scaledLabel: `At ${at}% culture: +${num(scaledNumber)} extra culture each minute`,
      }
    }
    case 'academy': {
      const scaledNumber = BUILDING_STATS.academy.spread * scale
      return {
        scaledNumber,
        baseLabel: `Base at 100% culture: +${num(BUILDING_STATS.academy.spread, 0)} culture to each adjacent owned tile`,
        scaledLabel: `At ${at}% culture: +${num(scaledNumber)} culture per adjacent tile`,
      }
    }
    case 'monument': {
      const scaledNumber = BUILDING_STATS.monument.convert * scale
      return {
        scaledNumber,
        baseLabel: `Base at 100% culture: convert ${num(BUILDING_STATS.monument.convert, 0)} foreign culture each minute`,
        scaledLabel: `At ${at}% culture: convert ${num(scaledNumber)} each minute`,
      }
    }
    case 'fortress': {
      const scaledNumber = BUILDING_STATS.fortress.speedBonus * scale
      return {
        scaledNumber,
        baseLabel: `Base at 100% culture: +${num(BUILDING_STATS.fortress.speedBonus * 100, 0)}% speed on your land (stacks, cap +${num(BUILDING_STATS.maxSpeedBonus * 100, 0)}%)`,
        scaledLabel: `At ${at}% culture: +${num(scaledNumber * 100, 0)}% speed on your land`,
      }
    }
    case 'beacon': {
      const scaledNumber = BUILDING_STATS.beacon.goldPerTile * scale
      return {
        scaledNumber,
        baseLabel: `Base at 100% culture: +${num(BUILDING_STATS.beacon.goldPerTile)} gold per captured tile`,
        scaledLabel: `At ${at}% culture: +${num(scaledNumber)} gold per captured tile`,
      }
    }
    case 'barracks': {
      const scaledNumber = BUILDING_STATS.barracks.killGold * scale
      const speed = BUILDING_STATS.barracks.speedBonus * scale
      return {
        scaledNumber,
        baseLabel: `Base at 100% culture: +${num(BUILDING_STATS.barracks.killGold, 0)} gold per elimination and +${num(BUILDING_STATS.barracks.speedBonus * 100, 0)}% trail speed`,
        scaledLabel: `At ${at}% culture: +${num(scaledNumber, 0)} gold per elimination and +${num(speed * 100, 0)}% trail speed`,
      }
    }
  }
}

export function speedMultiplier(args: {
  onTerritory: boolean
  fortressCultures: readonly number[]
  barracksCultures: readonly number[]
}): number {
  let bonus = 0
  if (args.onTerritory) {
    for (const culture of args.fortressCultures) bonus += BUILDING_STATS.fortress.speedBonus * (culture / 100)
  } else {
    for (const culture of args.barracksCultures) bonus += BUILDING_STATS.barracks.speedBonus * (culture / 100)
  }
  return 1 + Math.min(BUILDING_STATS.maxSpeedBonus, Math.max(0, bonus))
}

export function eliminationGold(barracksCultures: readonly number[]): number {
  let gold = 0
  for (const culture of barracksCultures) gold += BUILDING_STATS.barracks.killGold * (culture / 100)
  return gold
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
      ? ['shrine', 'market', 'mint', 'academy', 'monument']
      : ['mint', 'market', 'guild', 'fortress', 'barracks', 'beacon', 'shrine']
  const weighted = affordable.filter((building) => prefer.includes(building.id))
  const pool = weighted.length > 0 ? weighted : affordable
  return pool[Math.floor(rng() * pool.length)].id
}
