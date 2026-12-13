import {
  BUILDING_STATS,
  CULTURE_INCREMENT_PCT,
  INITIAL_CONQUEST_CULTURE_PCT,
} from '../config'

/** Player id → culture percent on one square. Absent keys mean 0%. */
export type CultureMap = Record<string, number>

export interface CultureCell {
  owner: string | null
  cultures: CultureMap
  building: string | null
}

export interface GrowthRules {
  increment: number
  shrineExtra: number
  academySpread: number
  monumentConvert: number
}

const FULL = 10_000

function toUnits(pct: number): number {
  return Math.round(pct * 100)
}

function fromUnits(units: Record<string, number>): CultureMap {
  const out: CultureMap = {}
  for (const [id, value] of Object.entries(units)) {
    if (value > 0) out[id] = value / 100
  }
  return out
}

function toUnitMap(cultures: CultureMap): Record<string, number> {
  const units: Record<string, number> = {}
  for (const [id, value] of Object.entries(cultures)) {
    const next = toUnits(value)
    if (next > 0) units[id] = next
  }
  return units
}

function unitTotal(units: Record<string, number>): number {
  let sum = 0
  for (const value of Object.values(units)) sum += value
  return sum
}

/** Shrink every non-holder entry so they sum to `room`, preserving ratios. */
function fitOthers(units: Record<string, number>, holder: string, room: number): void {
  const keys = Object.keys(units)
    .filter((id) => id !== holder && units[id] > 0)
    .sort()
  let others = 0
  for (const id of keys) others += units[id]
  if (others <= room) return
  if (room <= 0) {
    for (const id of keys) delete units[id]
    return
  }

  const next: Record<string, number> = {}
  let assigned = 0
  for (const id of keys) {
    next[id] = Math.floor((units[id] * room) / others)
    assigned += next[id]
  }
  let remainder = room - assigned
  const order = [...keys].sort(
    (a, b) => next[b] - next[a] || units[b] - units[a] || a.localeCompare(b),
  )
  for (let i = 0; i < order.length && remainder > 0; i++) {
    next[order[i]]++
    remainder--
  }
  for (const id of keys) {
    if (next[id] > 0) units[id] = next[id]
    else delete units[id]
  }
}

export function totalCulture(cultures: CultureMap): number {
  return unitTotal(toUnitMap(cultures)) / 100
}

/**
 * Add culture to one player. If the square would exceed 100%, that player's
 * new share is kept (capped at 100) and everyone else is scaled down.
 */
export function addCulture(cultures: CultureMap, playerId: string, amountPct: number): CultureMap {
  const units = toUnitMap(cultures)
  units[playerId] = Math.min(FULL, (units[playerId] ?? 0) + Math.max(0, toUnits(amountPct)))
  fitOthers(units, playerId, FULL - units[playerId])
  return fromUnits(units)
}

/**
 * Move up to `amountPct` from other cultures onto `playerId`.
 * The square's total culture does not increase.
 */
export function convertCulture(cultures: CultureMap, playerId: string, amountPct: number): CultureMap {
  const units = toUnitMap(cultures)
  const mine = units[playerId] ?? 0
  let others = 0
  for (const [id, value] of Object.entries(units)) {
    if (id !== playerId) others += value
  }
  const take = Math.min(Math.max(0, toUnits(amountPct)), others, FULL - mine)
  if (take <= 0) return fromUnits(units)
  fitOthers(units, playerId, others - take)
  units[playerId] = mine + take
  return fromUnits(units)
}

/** First touch of an empty square sets the initial percent. Later conquests blend. */
export function conquerSquare(
  cultures: CultureMap,
  playerId: string,
  initialPct: number = INITIAL_CONQUEST_CULTURE_PCT,
): CultureMap {
  if (unitTotal(toUnitMap(cultures)) <= 0) {
    const seeded = Math.min(FULL, Math.max(0, toUnits(initialPct)))
    return seeded > 0 ? { [playerId]: seeded / 100 } : {}
  }
  return addCulture(cultures, playerId, initialPct)
}

export function defaultGrowthRules(): GrowthRules {
  return {
    increment: CULTURE_INCREMENT_PCT,
    shrineExtra: BUILDING_STATS.shrine.extraCulture,
    academySpread: BUILDING_STATS.academy.spread,
    monumentConvert: BUILDING_STATS.monument.convert,
  }
}

/**
 * One culture tick. Growth, shrine bonus, and academy spread use the culture
 * from before this tick, then monuments convert foreign culture.
 * Only the current owner of a square receives growth.
 */
export function applyCultureGrowth(
  cells: CultureCell[],
  cols: number,
  rules: GrowthRules = defaultGrowthRules(),
): void {
  const rows = Math.floor(cells.length / cols)
  const snapshot = cells.map((cell) => ({
    owner: cell.owner,
    pct: cell.owner ? (cell.cultures[cell.owner] ?? 0) : 0,
    building: cell.building,
  }))
  const gain = new Float64Array(cells.length)
  const convert: { index: number; amount: number; owner: string }[] = []

  const neighbor = (index: number, dx: number, dy: number): number => {
    const x = (index % cols) + dx
    const y = Math.floor(index / cols) + dy
    if (x < 0 || y < 0 || x >= cols || y >= rows) return -1
    return y * cols + x
  }

  for (let i = 0; i < snapshot.length; i++) {
    const cell = snapshot[i]
    if (!cell.owner) continue
    const scaled = (base: number) => Math.round(base * cell.pct) / 100
    let amount = rules.increment
    if (cell.building === 'shrine') amount += scaled(rules.shrineExtra)
    gain[i] += amount

    if (cell.building === 'academy') {
      const spread = scaled(rules.academySpread)
      if (spread > 0) {
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const) {
          const next = neighbor(i, dx, dy)
          if (next < 0) continue
          if (snapshot[next].owner === cell.owner) gain[next] += spread
        }
      }
    }

    if (cell.building === 'monument') {
      convert.push({
        index: i,
        amount: scaled(rules.monumentConvert),
        owner: cell.owner,
      })
    }
  }

  for (let i = 0; i < cells.length; i++) {
    const owner = snapshot[i].owner
    if (!owner || gain[i] <= 0) continue
    cells[i].cultures = addCulture(cells[i].cultures, owner, gain[i])
  }
  for (const item of convert) {
    const cell = cells[item.index]
    cell.cultures = convertCulture(cell.cultures, item.owner, item.amount)
  }
}
