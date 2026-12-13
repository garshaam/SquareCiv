import { DIR_DELTA, opposite, rotate, type Dir as DirValue } from './direction'
import type { GameState, Player } from './types'

function cellAt(state: GameState, x: number, y: number) {
  return state.cells[y * state.cols + x]
}

function inBounds(state: GameState, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < state.cols && y < state.rows
}

function ahead(player: Player, dir: DirValue): { x: number; y: number } {
  const delta = DIR_DELTA[dir]
  return { x: player.x + delta.x, y: player.y + delta.y }
}

function candidateDirs(player: Player): DirValue[] {
  return [player.dir, rotate(player.dir, 1), rotate(player.dir, -1)]
}

const EDGE = 3

function isEdge(state: GameState, x: number, y: number): boolean {
  return x < EDGE || y < EDGE || x >= state.cols - EDGE || y >= state.rows - EDGE
}

function isOwnTrail(state: GameState, player: Player, dir: DirValue): boolean {
  const next = ahead(player, dir)
  if (!inBounds(state, next.x, next.y)) return true
  const cell = cellAt(state, next.x, next.y)
  if (cell.trail === player.id) return true
  // Keep raids off the border so a loop cannot swallow the whole map.
  return isEdge(state, next.x, next.y) && cell.owner !== player.id
}

function isEnemyTrail(state: GameState, player: Player, dir: DirValue): boolean {
  const next = ahead(player, dir)
  if (!inBounds(state, next.x, next.y)) return false
  const trail = cellAt(state, next.x, next.y).trail
  return trail !== null && trail !== player.id
}

function legalDirs(state: GameState, player: Player): DirValue[] {
  const safe = candidateDirs(player).filter((dir) => !isOwnTrail(state, player, dir))
  if (player.brain.aggressive) return safe
  const calm = safe.filter((dir) => !isEnemyTrail(state, player, dir))
  return calm.length > 0 ? calm : safe
}

function owns(state: GameState, player: Player, dir: DirValue): boolean {
  const next = ahead(player, dir)
  if (!inBounds(state, next.x, next.y)) return false
  return cellAt(state, next.x, next.y).owner === player.id
}

/**
 * First step of a path home that does not reverse or cross the bot's own trail.
 * Enemy trails are avoided unless `avoidEnemy` is false.
 */
function pathHome(state: GameState, player: Player, avoidEnemy: boolean, allowEdge = false): DirValue | null {
  const dirs = candidateDirs(player).filter((dir) => {
    if (isOwnTrail(state, player, dir)) return false
    if (avoidEnemy && isEnemyTrail(state, player, dir)) return false
    return true
  })

  type Node = { x: number; y: number; dir: DirValue; first: DirValue }
  const queue: Node[] = []
  const seen = new Uint8Array(state.cols * state.rows * 4)

  for (const dir of dirs) {
    const next = ahead(player, dir)
    const cell = cellAt(state, next.x, next.y)
    if (cell.owner === player.id) return dir
    queue.push({ x: next.x, y: next.y, dir, first: dir })
    seen[(next.y * state.cols + next.x) * 4 + dir] = 1
  }

  let steps = 0
  let head = 0
  while (head < queue.length && steps++ < 900) {
    const current = queue[head++]
    for (const dir of [current.dir, rotate(current.dir, 1), rotate(current.dir, -1)]) {
      if (dir === opposite(current.dir)) continue
      const x = current.x + DIR_DELTA[dir].x
      const y = current.y + DIR_DELTA[dir].y
      if (!inBounds(state, x, y)) continue
      const key = (y * state.cols + x) * 4 + dir
      if (seen[key]) continue
      const cell = cellAt(state, x, y)
      if (cell.trail === player.id) continue
      if (!allowEdge && isEdge(state, x, y) && cell.owner !== player.id) continue
      if (avoidEnemy && cell.trail && cell.trail !== player.id) continue
      seen[key] = 1
      if (cell.owner === player.id) return current.first
      queue.push({ x, y, dir, first: current.first })
    }
  }
  return null
}

export function decideBot(state: GameState, bot: Player): void {
  const brain = bot.brain
  const options = legalDirs(state, bot)
  const pick = (dir: DirValue | null | undefined): boolean => {
    if (dir === undefined || dir === null) return false
    if (!options.includes(dir) && dir !== bot.dir) {
      if (isOwnTrail(state, bot, dir)) return false
    }
    if (isOwnTrail(state, bot, dir)) return false
    bot.queued = dir
    return true
  }

  const homeDir = options.find((dir) => owns(state, bot, dir))
  const trailing = bot.trail.length > 0
  const panic = bot.trail.length >= brain.panic

  if (trailing && (brain.mode === 'home' || brain.stage >= 2 || panic)) {
    if (homeDir && pick(homeDir)) return
    const searched =
      pathHome(state, bot, !brain.aggressive) ??
      pathHome(state, bot, false) ??
      pathHome(state, bot, false, true)
    if (searched && pick(searched)) {
      brain.mode = 'home'
      return
    }
  }

  const onOwn = cellAt(state, bot.x, bot.y).owner === bot.id
  if (!trailing && onOwn) {
    if (brain.cooldown > 0) {
      brain.cooldown--
      brain.mode = 'wander'
      const stay = options.find((dir) => owns(state, bot, dir))
      pick(stay ?? options[0] ?? rotate(bot.dir, 1))
      return
    }
    brain.mode = 'raid'
    brain.stage = 0
    brain.left = 3 + Math.floor(state.rng() * 4)
    brain.side = 2 + Math.floor(state.rng() * 4)
    brain.turn = state.rng() < 0.5 ? 1 : -1
  }

  if (brain.mode === 'raid') {
    if (brain.left > 0 && options.includes(bot.dir)) {
      bot.queued = bot.dir
      brain.left--
      return
    }
    if (brain.stage < 2) {
      const turned = rotate(bot.dir, brain.turn)
      if (options.includes(turned)) {
        bot.queued = turned
        brain.stage++
        brain.left = brain.stage === 1 ? brain.side : 5 + Math.floor(state.rng() * 4)
        return
      }
    }
    brain.mode = 'home'
    if (homeDir && pick(homeDir)) return
  }

  const searched =
    pathHome(state, bot, !brain.aggressive) ?? pathHome(state, bot, false) ?? pathHome(state, bot, false, true)
  if (trailing && homeDir && pick(homeDir)) return
  if (searched && pick(searched)) return
  bot.queued = options[0] ?? rotate(bot.dir, brain.turn)
}
