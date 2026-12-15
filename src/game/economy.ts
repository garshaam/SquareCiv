export interface EconomyConfig {
  baseIncomePerTile: number
  mintPerSecond: number
  /** Gold/s at 100% culture for 0, 1, 2, 3, and 4 adjacent neutral tiles. */
  tradingPostRates: readonly number[]
}

export interface IncomeTile {
  x: number
  y: number
  owner: string | null
  /** Controlling player's culture percent on this tile. Ignored when unowned. */
  culturePct: number
  building: string | null
}

export function tradingPostGoldPerSecond(
  culturePct: number,
  neutralTiles: number,
  rates: readonly number[],
): number {
  if (neutralTiles <= 0 || rates.length === 0) return 0
  const index = Math.min(rates.length - 1, Math.floor(neutralTiles))
  return (rates[index] ?? 0) * (culturePct / 100)
}

/** Income for one tile. Neutral count is adjacent in-bounds tiles with no owner. */
export function tileIncome(tile: IncomeTile, neutralTiles: number, cfg: EconomyConfig): number {
  if (!tile.owner) return 0
  const scale = tile.culturePct / 100
  const base = cfg.baseIncomePerTile * scale
  const mint = tile.building === 'mint' ? cfg.mintPerSecond * scale : 0
  const frontier =
    tile.building === 'trading-post'
      ? tradingPostGoldPerSecond(tile.culturePct, neutralTiles, cfg.tradingPostRates)
      : 0
  return base + mint + frontier
}

const NEIGHBORS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const

/** Gold per second for every owner present in `tiles`. Missing in-bounds neighbors count as neutral. */
export function incomeByPlayer(
  tiles: readonly IncomeTile[],
  cols: number,
  rows: number,
  cfg: EconomyConfig,
): Record<string, number> {
  const at = new Map<string, IncomeTile>()
  for (const tile of tiles) at.set(`${tile.x},${tile.y}`, tile)

  const income: Record<string, number> = {}
  for (const tile of tiles) {
    if (!tile.owner) continue
    let neutral = 0
    for (const [dx, dy] of NEIGHBORS) {
      const x = tile.x + dx
      const y = tile.y + dy
      if (x < 0 || y < 0 || x >= cols || y >= rows) continue
      const neighbor = at.get(`${x},${y}`)
      if (!neighbor || !neighbor.owner) neutral++
    }
    income[tile.owner] = (income[tile.owner] ?? 0) + tileIncome(tile, neutral, cfg)
  }
  return income
}
