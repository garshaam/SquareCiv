export interface EconomyConfig {
  baseIncomePerTile: number
  marketBonus: number
  mintPerSecond: number
  guildAura: number
}

export interface IncomeTile {
  x: number
  y: number
  owner: string | null
  /** Controlling player's culture percent on this tile. Ignored when unowned. */
  culturePct: number
  building: string | null
}

export function guildAuraAmount(culturePct: number, cfg: EconomyConfig): number {
  return cfg.guildAura * (culturePct / 100)
}

/** Income for one tile. `adjacentGuildAuras` is already scaled by each guild's culture. */
export function tileIncome(tile: IncomeTile, adjacentGuildAuras: number, cfg: EconomyConfig): number {
  if (!tile.owner) return 0
  const scale = tile.culturePct / 100
  const base = cfg.baseIncomePerTile * scale
  const market = tile.building === 'market' ? base * cfg.marketBonus * scale : 0
  const mint = tile.building === 'mint' ? cfg.mintPerSecond * scale : 0
  return base + market + mint + adjacentGuildAuras
}

const NEIGHBORS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const

/**
 * Gold per second for every owner present in `tiles`.
 * A guild pays its neighbors; it does not pay itself. Enemy guilds do not pay you.
 */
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
    let aura = 0
    for (const [dx, dy] of NEIGHBORS) {
      const x = tile.x + dx
      const y = tile.y + dy
      if (x < 0 || y < 0 || x >= cols || y >= rows) continue
      const neighbor = at.get(`${x},${y}`)
      if (!neighbor || neighbor.owner !== tile.owner || neighbor.building !== 'guild') continue
      aura += guildAuraAmount(neighbor.culturePct, cfg)
    }
    income[tile.owner] = (income[tile.owner] ?? 0) + tileIncome(tile, aura, cfg)
  }
  return income
}
