/**
 * Square Civ tuning.
 *
 * Every gameplay number lives here: arena size, movement, culture, income,
 * and building magnitudes. Culture percents are on a 0–100 scale.
 *
 * Culture rules
 * -------------
 * INITIAL_CONQUEST_CULTURE_PCT is granted only the first time a square is
 * ever owned. A later capture changes the owner and leaves the percentages
 * already on the square unchanged. While a player holds a square, their share
 * grows by CULTURE_INCREMENT_PCT every CULTURE_TICK_INTERVAL_MS, starting from
 * whatever they already have (including 0). Shares on a square stay within
 * 0–100%. When a gain would pass 100%, the other cultures shrink in proportion.
 *
 * Building effects scale linearly with the controlling culture on the tile
 * that holds the building: effect = base * (culture% / 100).
 */

export const INITIAL_CONQUEST_CULTURE_PCT = 20
export const CULTURE_INCREMENT_PCT = 10
export const CULTURE_TICK_INTERVAL_MS = 60_000

export const GRID_COLS = 88
export const GRID_ROWS = 60

/** How many cells a player crosses per second before building speed bonuses. */
export const MOVE_CELLS_PER_SECOND = 6

/**
 * After spawning, movement is slower and — until you press a direction —
 * the human turns to stay inside their new home instead of driving straight out.
 */
export const SPAWN_CALM_MS = 2_200
export const SPAWN_CALM_SPEED = 0.4

/** Side length of the square painted when a player spawns or respawns. */
export const STARTING_TERRITORY_SIZE = 5

export const BOT_COUNT = 6
export const RESPAWN_DELAY_MS = 3_000
/** Fraction of carried gold kept after an elimination. */
export const DEATH_MONEY_KEPT = 0.6
/** Small gold stipend after elimination. Building prices are far above this. */
export const RESPAWN_MONEY_FLOOR = 40

export const HUMAN_NAME = 'You'
export const HUMAN_COLOR = '#ffd56a'
export const HUMAN_STARTING_MONEY = 100
export const BOT_STARTING_MONEY = 70

/**
 * Gold per second from one owned tile at 100% controller culture,
 * before buildings. Actual tile income is this value times culture/100.
 */
export const BASE_INCOME_PER_TILE_PER_SECOND = 0.75

export const BOT_BUILD_INTERVAL_MS = 6_500

export const BOT_ROSTER = [
  { name: 'Vale', color: '#ff5d73' },
  { name: 'Bramble', color: '#2fce8f' },
  { name: 'Quill', color: '#5b8cff' },
  { name: 'Sable', color: '#c86bff' },
  { name: 'Marrow', color: '#ff8c42' },
  { name: 'Lark', color: '#3ad7e0' },
] as const

/**
 * Building magnitudes are the effect at 100% culture on the building's tile.
 * At 20% culture a building produces a fifth of that.
 * Costs stay at the 10× scale. Gold rates are set so a mint or a
 * 3-neighbor trading post pays back in the same few minutes as a beacon
 * at the capture rate measured from bot matches (~3.5 tiles/s at ~25% culture).
 *
 * mint.perSecond              Gold per second on this tile at 100% culture.
 * tradingPost.rates           Gold per second at 100% culture for 0–4 adjacent
 *                             neutral tiles. Not linear: 3 neighbors pays
 *                             back twice as fast as a mint, 2 about 50% faster,
 *                             1 slower than a mint, 0 nothing.
 * academy.spread              Culture points added per minute on each owned tile in radius.
 *                             Always the full amount. Does not scale with culture.
 * academy.convert             Foreign culture converted per minute on those tiles and this one.
 *                             Always the full amount. Does not scale with culture.
 * fortress.speedBonus         Speed added while on your own land.
 * barracks.speedBonus         Speed added on neutral and enemy land.
 * beacon.goldPerTile          Gold per captured tile at 100% culture.
 * maxSpeedBonus               Cap on stacked speed from either speed building.
 */
export const BUILDING_STATS = {
  mint: { cost: 550, perSecond: 20 },
  tradingPost: { cost: 825, rates: [0, 22, 45, 60, 75] },
  academy: { cost: 2_400, spread: 8, convert: 10, radius: 2 },
  fortress: { cost: 700, speedBonus: 0.4 },
  barracks: { cost: 800, speedBonus: 0.45 },
  beacon: { cost: 400, goldPerTile: 2 },
  maxSpeedBonus: 0.5,
} as const

export const CONFIG = {
  INITIAL_CONQUEST_CULTURE_PCT,
  CULTURE_INCREMENT_PCT,
  CULTURE_TICK_INTERVAL_MS,
  GRID_COLS,
  GRID_ROWS,
  MOVE_CELLS_PER_SECOND,
  SPAWN_CALM_MS,
  SPAWN_CALM_SPEED,
  STARTING_TERRITORY_SIZE,
  BOT_COUNT,
  RESPAWN_DELAY_MS,
  DEATH_MONEY_KEPT,
  RESPAWN_MONEY_FLOOR,
  HUMAN_NAME,
  HUMAN_COLOR,
  HUMAN_STARTING_MONEY,
  BOT_STARTING_MONEY,
  BASE_INCOME_PER_TILE_PER_SECOND,
  BOT_BUILD_INTERVAL_MS,
  BOT_ROSTER,
  BUILDING_STATS,
} as const
