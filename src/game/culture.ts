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
  academySpread: number
  academyConvert: number
  academyRadius: number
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
  return {
    increment: CULTURE_INCREMENT_PCT,
    academySpread: BUILDING_STATS.academy.spread,
    academyConvert: BUILDING_STATS.academy.convert,
    academyRadius: BUILDING_STATS.academy.radius,
  }
}

/**
 * One culture tick. Base growth uses pre-tick culture. An academy spreads
 * that culture onto owned tiles in radius, then converts foreign culture
 * on those tiles and on itself.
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
  const convert = new Float64Array(cells.length)

  const within = (index: number, radius: number, visit: (next: number) => void) => {
    const x = index % cols
    const y = Math.floor(index / cols)
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx === 0 && dy === 0) continue
        if (Math.max(Math.abs(dx), Math.abs(dy)) > radius) continue
        const nx = x + dx
        const ny = y + dy
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue
        visit(ny * cols + nx)
      }
    }
  }

  for (let i = 0; i < snapshot.length; i++) {
    const cell = snapshot[i]
    if (!cell.owner) continue
    const scaled = (base: number) => Math.round(base * cell.pct) / 100
    gain[i] += rules.increment

    if (cell.building === 'academy') {
      const spread = scaled(rules.academySpread)
      const amount = scaled(rules.academyConvert)
      if (spread > 0) {
        within(i, rules.academyRadius, (next) => {
          if (snapshot[next].owner === cell.owner) gain[next] += spread
        })
      }
      if (amount > 0) {
        convert[i] += amount
        within(i, rules.academyRadius, (next) => {
          if (snapshot[next].owner === cell.owner) convert[next] += amount
        })
      }
    }
  }

  for (let i = 0; i < cells.length; i++) {
    const owner = snapshot[i].owner
    if (!owner || gain[i] <= 0) continue
    cells[i].cultures = addCulture(cells[i].cultures, owner, gain[i])
  }
  for (let i = 0; i < cells.length; i++) {
    const owner = snapshot[i].owner
    if (!owner || convert[i] <= 0) continue
    cells[i].cultures = convertCulture(cells[i].cultures, owner, convert[i])
  }
}
