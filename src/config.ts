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
/** Respawn keeps enough gold to buy the cheapest building (Market). */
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
 * Building magnitudes are the effect at 100% culture on the tile.
 * At 20% culture a building produces a fifth of that.
 *
 * market.bonus      Extra fraction of that tile's base income. 1.5 → the
 *                   tile earns base * (1 + 1.5 * culture) .
 * mint.perSecond    Flat gold per second.
 * guild.aura        Flat gold per second added to each adjacent owned tile.
 * shrine.extraCulture   Extra culture points added on each culture tick.
 * academy.spread    Culture points pushed to each adjacent owned tile per tick.
 * monument.convert  Culture points converted from other players per tick.
 * fortress.speedBonus   Added to move speed while standing on your own land.
 * barracks.speedBonus   Added to move speed while you are trailing.
 * barracks.killGold     Gold gained when you eliminate another player.
 * beacon.goldPerTile    Bonus gold for every tile closed in a capture.
 * maxSpeedBonus         Cap on stacked fortress or barracks speed.
 */
export const BUILDING_STATS = {
  market: { cost: 35, bonus: 1.5 },
  mint: { cost: 55, perSecond: 4 },
  guild: { cost: 75, aura: 0.5 },
  shrine: { cost: 45, extraCulture: 10 },
  academy: { cost: 110, spread: 4 },
  monument: { cost: 130, convert: 8 },
  fortress: { cost: 70, speedBonus: 0.2 },
  beacon: { cost: 40, goldPerTile: 2 },
  barracks: { cost: 80, speedBonus: 0.14, killGold: 36 },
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
