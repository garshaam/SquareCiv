/**
 * Square Civ tuning.
 *
 * Every gameplay number lives here: arena size, movement, culture, income,
 * and building magnitudes. Culture percents are on a 0–100 scale.
 *
 * Culture rules
 * -------------
 * An unconquered square (no culture history) starts the conqueror at
 * INITIAL_CONQUEST_CULTURE_PCT. While a player holds a square, their share
 * grows by CULTURE_INCREMENT_PCT every CULTURE_TICK_INTERVAL_MS.
 * Shares on a square always stay within 0–100%. When a gain or a conquest
 * would pass 100%, the other cultures shrink in proportion, so history is
 * kept instead of being wiped.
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
 * Costs are 10× the previous roster. Academy and Monument cost more than
 * that again because their aura covers every owned tile in a Chebyshev radius.
 *
 * mint.perSecond              Flat gold per second on this tile.
 * tradingPost.perNeutral      Gold per second for each adjacent unowned tile.
 * academy.spread / radius     Culture points pushed to each owned tile in radius.
 * monument.convert / radius   Foreign culture converted on each owned tile in radius.
 * fortress.speedBonus         Added to move speed while standing on your own land.
 * beacon.goldPerTile          Bonus gold for every tile closed in a capture.
 * maxSpeedBonus               Cap on stacked fortress speed.
 */
export const BUILDING_STATS = {
  mint: { cost: 550, perSecond: 4 },
  tradingPost: { cost: 650, perNeutral: 1.75 },
  academy: { cost: 2_200, spread: 4, radius: 2 },
  monument: { cost: 2_800, convert: 8, radius: 2 },
  fortress: { cost: 700, speedBonus: 0.2 },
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
