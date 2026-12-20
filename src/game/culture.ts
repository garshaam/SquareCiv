import { CULTURE_INCREMENT_PCT, INITIAL_CONQUEST_CULTURE_PCT } from '../config'

/** Player id → culture percent on one square. Absent keys mean 0%. */
export type CultureMap = Record<string, number>

export interface CultureCell {
  owner: string | null
  cultures: CultureMap
  building: string | null
}

export interface GrowthRules {
  increment: number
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

/** Seed the first owner of a square that has never been owned. */
export function conquerSquare(
  _cultures: CultureMap,
  playerId: string,
  initialPct: number = INITIAL_CONQUEST_CULTURE_PCT,
): CultureMap {
  const seeded = Math.min(FULL, Math.max(0, toUnits(initialPct)))
  return seeded > 0 ? { [playerId]: seeded / 100 } : {}
}

/**
 * Take de-jure ownership. The 20% grant happens once, the first time the
 * square is ever owned. Recapture leaves every culture percent untouched.
 */
export function takeOwnership(
  cultures: CultureMap,
  playerId: string,
  everOwned: boolean,
  initialPct: number = INITIAL_CONQUEST_CULTURE_PCT,
): { cultures: CultureMap; everOwned: true } {
  if (everOwned) return { cultures, everOwned: true }
  return { cultures: conquerSquare(cultures, playerId, initialPct), everOwned: true }
}

export function defaultGrowthRules(): GrowthRules {
  return { increment: CULTURE_INCREMENT_PCT }
}

/** One culture tick. Owned squares gain `increment` for whoever held them at the start. */
export function applyCultureGrowth(
  cells: CultureCell[],
  _cols: number,
  rules: GrowthRules = defaultGrowthRules(),
): void {
  const owners = cells.map((cell) => cell.owner)
  for (let i = 0; i < cells.length; i++) {
    const owner = owners[i]
    if (!owner) continue
    cells[i].cultures = addCulture(cells[i].cultures, owner, rules.increment)
  }
}
