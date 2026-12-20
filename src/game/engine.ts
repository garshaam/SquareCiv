import { decideBot } from './ai'
import {
  buildingDef,
  captureBonusGold,
  chooseBotBuilding,
  placeBuilding,
  fortressSlow,
  speedMultiplier,
  type BuildingId,
} from './buildings'
import { captureTrail } from './capture'
import {
  BOT_BUILD_INTERVAL_MS,
  BOT_COUNT,
  BOT_ROSTER,
  BOT_STARTING_MONEY,
  BUILDING_STATS,
  BASE_INCOME_PER_TILE_PER_SECOND,
  DEATH_MONEY_KEPT,
  GRID_COLS,
  GRID_ROWS,
  HUMAN_COLOR,
  HUMAN_NAME,
  HUMAN_STARTING_MONEY,
  MOVE_CELLS_PER_SECOND,
  SPAWN_CALM_MS,
  SPAWN_CALM_SPEED,
  RESPAWN_DELAY_MS,
  RESPAWN_MONEY_FLOOR,
  STARTING_TERRITORY_SIZE,
  CULTURE_TICK_INTERVAL_MS,
} from '../config'
import { applyCultureGrowth, takeOwnership } from './culture'
import { DIR_DELTA, Dir, opposite, resolveTurn, rotate, type Dir as DirValue } from './direction'
import { incomeByPlayer, type EconomyConfig, type IncomeTile } from './economy'
import type { BotBrain, Cell, GameEvent, GameState, Player } from './types'

export { Dir } from './direction'
export type { GameEvent, GameState, Player, Cell } from './types'

export interface MatchSeat {
  id: string
  name: string
  color: string
  bot: boolean
  money?: number
}

export interface CreateGameOptions {
  cols?: number
  rows?: number
  botCount?: number
  seed?: number
  startingSize?: number
  startingMoney?: number
  humanStart?: { x: number; y: number }
  humanDir?: DirValue
  humanTerritory?: { x: number; y: number }[]
}

const ECONOMY: EconomyConfig = {
  baseIncomePerTile: BASE_INCOME_PER_TILE_PER_SECOND,
  mintPerSecond: BUILDING_STATS.mint.perSecond,
  tradingPostRates: BUILDING_STATS.tradingPost.rates,
}

function mulberry32(seed: number): () => number {
  let value = seed >>> 0
  return () => {
    value = (value + 0x6d2b79f5) | 0
    let t = Math.imul(value ^ (value >>> 15), 1 | value)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function emptyBrain(index: number, rng: () => number): BotBrain {
  return {
    mode: 'wander',
    stage: 0,
    left: 0,
    side: 4,
    turn: rng() < 0.5 ? 1 : -1,
    cooldown: 8 + index * 2,
    panic: 8 + (index % 4),
    aggressive: index % 2 === 0,
    lastBuild: -10_000,
  }
}

function makePlayer(
  id: string,
  name: string,
  color: string,
  bot: boolean,
  money: number,
  index: number,
  rng: () => number,
): Player {
  return {
    id,
    name,
    color,
    bot,
    alive: true,
    x: 0,
    y: 0,
    dir: Dir.Right,
    queued: null,
    progress: 0,
    speed: 1,
    trail: [],
    money,
    kills: 0,
    deaths: 0,
    respawnAt: 0,
    calmUntil: 0,
  lastDeath: '',
  departed: false,
  brain: emptyBrain(index, rng),
}
}

export function getCell(state: GameState, x: number, y: number): Cell {
  return state.cells[y * state.cols + x]
}

function inBounds(state: GameState, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < state.cols && y < state.rows
}

export function playerById(state: GameState, id: string): Player | undefined {
  return state.players.find((player) => player.id === id)
}

function pushEvent(state: GameState, event: GameEvent): void {
  state.events.push(event)
}

/** Humans hear their own toasts. Bots stay quiet, including in a solo match. */
function hears(player: Player): boolean {
  return !player.bot
}

function culturesOf(state: GameState, playerId: string, building: BuildingId): number[] {
  const found: number[] = []
  for (const cell of state.cells) {
    if (cell.owner === playerId && cell.building === building) {
      found.push(cell.cultures[playerId] ?? 0)
    }
  }
  return found
}

function projectTiles(state: GameState): IncomeTile[] {
  const tiles: IncomeTile[] = []
  for (let y = 0; y < state.rows; y++) {
    for (let x = 0; x < state.cols; x++) {
      const cell = getCell(state, x, y)
      if (!cell.owner) continue
      tiles.push({
        x,
        y,
        owner: cell.owner,
        culturePct: cell.cultures[cell.owner] ?? 0,
        building: cell.building,
      })
    }
  }
  return tiles
}

function refreshIncome(state: GameState): void {
  state.incomes = incomeByPlayer(projectTiles(state), state.cols, state.rows, ECONOMY)
}

export function incomePerSecond(state: GameState, playerId: string): number {
  return incomeByPlayer(projectTiles(state), state.cols, state.rows, ECONOMY)[playerId] ?? 0
}

export function queueDirection(state: GameState, playerId: string, dir: DirValue): void {
  const player = playerById(state, playerId)
  if (!player || !player.alive) return
  player.queued = dir
}

function paintCell(state: GameState, x: number, y: number, playerId: string): void {
  if (!inBounds(state, x, y)) return
  const cell = getCell(state, x, y)
  const claimed = takeOwnership(cell.cultures, playerId, cell.everOwned)
  cell.owner = playerId
  cell.building = null
  cell.trail = null
  cell.cultures = claimed.cultures
  cell.everOwned = claimed.everOwned
}

function paintList(state: GameState, player: Player, cells: readonly { x: number; y: number }[]): void {
  for (const point of cells) paintCell(state, point.x, point.y, player.id)
}

function facingCenter(state: GameState, x: number, y: number): DirValue {
  const dx = state.cols / 2 - x
  const dy = state.rows / 2 - y
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? Dir.Right : Dir.Left
  return dy >= 0 ? Dir.Down : Dir.Up
}

function squareFits(state: GameState, left: number, top: number, size: number, margin: number): boolean {
  if (left < margin || top < margin) return false
  if (left + size > state.cols - margin || top + size > state.rows - margin) return false
  for (let y = top - 1; y <= top + size; y++) {
    for (let x = left - 1; x <= left + size; x++) {
      if (!inBounds(state, x, y)) continue
      const cell = getCell(state, x, y)
      if (cell.owner || cell.trail) return false
    }
  }
  const cx = left + size / 2
  const cy = top + size / 2
  for (const player of state.players) {
    if (!player.alive) continue
    if (Math.abs(player.x - cx) < size && Math.abs(player.y - cy) < size) return false
  }
  return true
}

function findOpenSquare(state: GameState, size: number): { x: number; y: number } | null {
  const margin = 2
  for (let attempt = 0; attempt < 80; attempt++) {
    const x = margin + Math.floor(state.rng() * Math.max(1, state.cols - size - margin * 2))
    const y = margin + Math.floor(state.rng() * Math.max(1, state.rows - size - margin * 2))
    if (squareFits(state, x, y, size, margin)) return { x, y }
  }
  for (let y = margin; y <= state.rows - size - margin; y += 2) {
    for (let x = margin; x <= state.cols - size - margin; x += 2) {
      if (squareFits(state, x, y, size, 1)) return { x, y }
    }
  }
  return null
}

function placeSquare(state: GameState, player: Player, left: number, top: number, size: number): void {
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) paintCell(state, left + x, top + y, player.id)
  }
  player.x = left + Math.floor((size - 1) / 2)
  player.y = top + Math.floor((size - 1) / 2)
  player.dir = facingCenter(state, player.x, player.y)
  player.calmUntil = state.time + SPAWN_CALM_MS
  player.queued = null
  player.progress = 0
  player.trail = []
  player.alive = true
}

function dropPlayer(state: GameState, player: Player, text: string): void {
  if (!player.alive) return
  player.alive = false
  player.deaths++
  player.respawnAt = state.time + RESPAWN_DELAY_MS
  player.lastDeath = text
  player.progress = 0
  player.queued = null
  player.trail = []
  player.money = Math.max(RESPAWN_MONEY_FLOOR, player.money * DEATH_MONEY_KEPT)
  player.brain.mode = 'wander'
  player.brain.stage = 0
  for (const cell of state.cells) {
    if (cell.trail === player.id) cell.trail = null
    if (cell.owner === player.id) {
      cell.owner = null
      cell.building = null
    }
  }
  if (hears(player)) {
    pushEvent(state, { type: 'death', playerId: player.id, text })
  }
}

/** Remove a disconnected player. Their snake dies and they do not respawn. */
export function departPlayer(state: GameState, playerId: string): void {
  const player = playerById(state, playerId)
  if (!player || player.departed) return
  player.departed = true
  if (player.alive) killPlayer(state, player, hears(player) ? 'Left' : `${player.name} left`)
  player.alive = false
  player.respawnAt = Number.POSITIVE_INFINITY
  player.queued = null
  player.trail = []
}

function payBounty(state: GameState, killer: Player, victim: Player, announce = true, text?: string): void {
  if (killer.id === victim.id) return
  killer.kills++
  if (announce && hears(killer)) {
    pushEvent(state, {
      type: 'eliminate',
      playerId: killer.id,
      text: text ?? `Cut ${victim.name}`,
    })
  }
}

/** Sheltered at spawn: no trail yet, still on the fresh home, and not committed to a raid. */
export function isHomeMode(state: GameState, player: Player): boolean {
  if (!player.alive || player.trail.length > 0) return false
  if (!inBounds(state, player.x, player.y)) return false
  if (getCell(state, player.x, player.y).owner !== player.id) return false
  if (player.bot) return state.time < player.calmUntil
  const reverse = player.queued !== null && player.queued === opposite(player.dir)
  return player.queued === null || reverse || state.time < player.calmUntil
}

function killPlayer(
  state: GameState,
  victim: Player,
  text: string,
  killer?: Player,
  bountyText?: string,
): void {
  if (!victim.alive) return
  dropPlayer(state, victim, text)
  if (killer) payBounty(state, killer, victim, true, bountyText)
}

function closeLoop(state: GameState, player: Player): void {
  const rows = state.rows
  const cols = state.cols
  const owners: (string | null)[][] = Array.from({ length: rows }, (_, y) =>
    state.cells.slice(y * cols, (y + 1) * cols).map((cell) => cell.owner),
  )
  const captured = captureTrail(owners, player.id, player.trail)
  const doomed = new Set<string>()
  for (const point of captured) {
    const cell = getCell(state, point.x, point.y)
    if (cell.trail && cell.trail !== player.id) doomed.add(cell.trail)
    const previous = cell.owner
    const claimed = takeOwnership(cell.cultures, player.id, cell.everOwned)
    cell.owner = player.id
    if (previous !== player.id) cell.building = null
    cell.trail = null
    cell.cultures = claimed.cultures
    cell.everOwned = claimed.everOwned
  }
  for (const point of player.trail) {
    const cell = getCell(state, point.x, point.y)
    if (cell.trail === player.id) cell.trail = null
  }
  const gained = captured.length
  player.trail = []
  if (player.bot) {
    player.brain.mode = 'wander'
    player.brain.stage = 0
    player.brain.cooldown = 2 + Math.floor(state.rng() * 5)
  }
  if (gained > 0) {
    player.money += captureBonusGold(culturesOf(state, player.id, 'beacon'), gained)
    if (hears(player)) {
      pushEvent(state, {
        type: 'capture',
        playerId: player.id,
        text: `+${gained}`,
      })
    }
  }
  for (const id of doomed) {
    const victim = playerById(state, id)
    if (victim) killPlayer(state, victim, `${player.name} enclosed ${victim.name}`, player)
  }
}

function stayHome(state: GameState, player: Player): void {
  if (player.bot || player.trail.length > 0) return
  // A reverse does not count as steering yet, or the snake leaves home in the
  // old direction and can run straight into the border.
  if (player.queued !== null && player.queued !== opposite(player.dir)) return
  if (getCell(state, player.x, player.y).owner !== player.id) return
  const inside = (dir: DirValue) => {
    const nx = player.x + DIR_DELTA[dir].x
    const ny = player.y + DIR_DELTA[dir].y
    return inBounds(state, nx, ny) && getCell(state, nx, ny).owner === player.id
  }
  if (inside(player.dir)) return
  const right = rotate(player.dir, 1)
  const left = rotate(player.dir, -1)
  if (inside(right)) player.dir = right
  else if (inside(left)) player.dir = left
}

function commitStep(state: GameState, player: Player): void {
  if (!player.alive) return
  stayHome(state, player)
  const delta = DIR_DELTA[player.dir]
  const nextX = player.x + delta.x
  const nextY = player.y + delta.y
  if (!inBounds(state, nextX, nextY)) {
    const text = hears(player) ? 'Border' : `${player.name} border`
    killPlayer(state, player, text)
    return
  }

  const other = state.players.find(
    (candidate) => candidate.alive && candidate.id !== player.id && candidate.x === nextX && candidate.y === nextY,
  )
  if (other) {
    const attackerHome = isHomeMode(state, player)
    const defenderHome = isHomeMode(state, other)
    if (attackerHome && defenderHome) return
    if (defenderHome && !attackerHome) {
      killPlayer(state, other, 'Home', player, `Home ${other.name}`)
    } else if (attackerHome && !defenderHome) {
      killPlayer(state, player, 'Home', other)
      return
    } else {
      dropPlayer(state, player, 'Head-on')
      dropPlayer(state, other, 'Head-on')
      payBounty(state, player, other, false)
      payBounty(state, other, player, false)
      return
    }
  }

  const nextCell = getCell(state, nextX, nextY)
  if (nextCell.trail === player.id) {
    killPlayer(state, player, hears(player) ? 'Own trail' : `${player.name} own trail`)
    return
  }
  if (nextCell.trail && !isHomeMode(state, player)) {
    const victim = playerById(state, nextCell.trail)
    if (victim && !isHomeMode(state, victim)) {
      killPlayer(
        state,
        victim,
        hears(victim) ? player.name : victim.name,
        player,
      )
    }
  }

  if (!player.alive) return
  const leavingX = player.x
  const leavingY = player.y
  const leaving = getCell(state, leavingX, leavingY)
  player.x = nextX
  player.y = nextY
  if (leaving.owner !== player.id) {
    leaving.trail = player.id
    player.trail.push({ x: leavingX, y: leavingY })
  }
  const arrived = getCell(state, nextX, nextY)
  if (arrived.owner === player.id && player.trail.length > 0) closeLoop(state, player)
  if (!player.alive) return
  if (player.bot) decideBot(state, player)
  player.dir = resolveTurn(player.dir, player.queued)
}

export function advanceCell(state: GameState, playerId: string): void {
  const player = playerById(state, playerId)
  if (!player || !player.alive) return
  commitStep(state, player)
}

export function spawnAvailable(state: GameState): boolean {
  for (let size = STARTING_TERRITORY_SIZE; size >= 2; size--) {
    if (findOpenSquare(state, size)) return true
  }
  return false
}

function respawn(state: GameState, player: Player): void {
  for (let size = STARTING_TERRITORY_SIZE; size >= 2; size--) {
    const spot = findOpenSquare(state, size)
    if (!spot) continue
    placeSquare(state, player, spot.x, spot.y, size)
    player.money = Math.max(player.money, RESPAWN_MONEY_FLOOR)
    if (hears(player)) {
      pushEvent(state, { type: 'respawn', playerId: player.id, text: 'Up' })
    }
    return
  }
}

function checkVictory(state: GameState): void {
  if (state.winnerId) return
  const active = state.players.filter((player) => !player.departed)
  const alive = active.filter((player) => player.alive)
  if (alive.length !== 1) return
  const dead = active.filter((player) => !player.alive)
  const someoneLeft = state.players.some((player) => player.departed)
  if (dead.length === 0 && !someoneLeft) return
  if (dead.some((player) => state.time < player.respawnAt)) return
  if (dead.length > 0 && spawnAvailable(state)) return
  state.winnerId = alive[0].id
  pushEvent(state, {
    type: 'respawn',
    playerId: alive[0].id,
    text: hears(alive[0]) ? 'Victory' : alive[0].name,
  })
}

function botBuild(state: GameState, bot: Player): void {
  const owned: { x: number; y: number; culture: number }[] = []
  let cultureSum = 0
  for (let y = 0; y < state.rows; y++) {
    for (let x = 0; x < state.cols; x++) {
      const cell = getCell(state, x, y)
      if (cell.owner !== bot.id) continue
      const culture = cell.cultures[bot.id] ?? 0
      cultureSum += culture
      if (!cell.building) owned.push({ x, y, culture })
    }
  }
  if (owned.length === 0) return
  const avg = cultureSum / Math.max(1, owned.length)
  const choice = chooseBotBuilding(bot.money, avg, state.rng)
  if (!choice) return
  owned.sort((a, b) => b.culture - a.culture)
  const pool = owned.slice(0, Math.min(8, owned.length))
  const tile = pool[Math.floor(state.rng() * pool.length)]
  tryBuild(state, bot.id, tile.x, tile.y, choice)
}

export function tryBuild(
  state: GameState,
  playerId: string,
  x: number,
  y: number,
  buildingId: BuildingId,
): boolean {
  const player = playerById(state, playerId)
  if (!player || !player.alive || !inBounds(state, x, y)) return false
  const cell = getCell(state, x, y)
  const result = placeBuilding({
    tileOwner: cell.owner,
    playerId,
    money: player.money,
    buildingId,
    currentBuilding: cell.building,
    allowReplace: !player.bot,
  })
  if (!result.ok) return false
  player.money = result.money
  cell.building = result.building
  refreshIncome(state)
  if (hears(player)) {
    pushEvent(state, {
      type: 'build',
      playerId: player.id,
      text: buildingDef(result.building).name,
    })
  }
  return true
}

export function runCultureTick(state: GameState): void {
  applyCultureGrowth(state.cells, state.cols)
  refreshIncome(state)
}

function speeds(state: GameState): Map<string, number> {
  const bases = new Map<string, number[]>()
  const camps = new Map<string, number[]>()
  const forts = new Map<string, { x: number; y: number }[]>()
  for (const player of state.players) {
    bases.set(player.id, [])
    camps.set(player.id, [])
    forts.set(player.id, [])
  }
  for (let y = 0; y < state.rows; y++) {
    for (let x = 0; x < state.cols; x++) {
      const cell = getCell(state, x, y)
      if (!cell.owner || !cell.building) continue
      const culture = cell.cultures[cell.owner] ?? 0
      if (cell.building === 'base') bases.get(cell.owner)?.push(culture)
      else if (cell.building === 'camp') camps.get(cell.owner)?.push(culture)
      else if (cell.building === 'fortress') forts.get(cell.owner)?.push({ x, y })
    }
  }
  const radius = BUILDING_STATS.fortress.radius
  const out = new Map<string, number>()
  for (const player of state.players) {
    if (!player.alive) continue
    const px = Math.floor(player.x)
    const py = Math.floor(player.y)
    const here = inBounds(state, px, py) ? getCell(state, px, py) : null
    let speed = speedMultiplier(here?.owner === player.id, bases.get(player.id) ?? [], camps.get(player.id) ?? [])
    const owner = here?.owner
    if (owner && owner !== player.id) {
      let count = 0
      for (const fort of forts.get(owner) ?? []) {
        if (Math.max(Math.abs(fort.x - px), Math.abs(fort.y - py)) <= radius) count++
      }
      speed *= fortressSlow(count)
    }
    out.set(player.id, speed)
  }
  return out
}

export function update(state: GameState, dt: number): void {
  if (dt <= 0 || state.winnerId) return
  state.time += dt
  state.pulse = Math.max(0, state.pulse - dt / 480)

  const moveSpeed = speeds(state)
  for (const player of state.players) {
    if (!player.alive) {
      if (!player.departed && state.time >= player.respawnAt) respawn(state, player)
      continue
    }
    const speed = moveSpeed.get(player.id) ?? 1
    player.speed = speed
    const waiting =
      !player.bot &&
      player.queued === null &&
      player.trail.length === 0 &&
      inBounds(state, player.x, player.y) &&
      getCell(state, player.x, player.y).owner === player.id
    const calm = state.time < player.calmUntil || waiting ? SPAWN_CALM_SPEED : 1
    const cellMs = 1000 / (MOVE_CELLS_PER_SECOND * speed * calm)
    player.progress += dt / cellMs
    let guard = 0
    while (player.progress >= 1 && player.alive && guard++ < 8) {
      player.progress -= 1
      commitStep(state, player)
    }
  }

  refreshIncome(state)
  for (const player of state.players) {
    if (!player.alive) continue
    player.money += (state.incomes[player.id] ?? 0) * (dt / 1000)
    if (player.bot && state.time - player.brain.lastBuild >= BOT_BUILD_INTERVAL_MS) {
      player.brain.lastBuild = state.time
      botBuild(state, player)
    }
  }

  checkVictory(state)

  state.cultureAcc += dt
  let ticks = 0
  while (state.cultureAcc >= CULTURE_TICK_INTERVAL_MS && ticks++ < 6) {
    state.cultureAcc -= CULTURE_TICK_INTERVAL_MS
    runCultureTick(state)
    state.pulse = 1
  }
}

export interface ScoreRow {
  id: string
  name: string
  color: string
  alive: boolean
  tiles: number
  avgCulture: number
  income: number
  kills: number
  bot: boolean
}

export function scoreboard(state: GameState): ScoreRow[] {
  const tiles = new Map<string, number>()
  const culture = new Map<string, number>()
  for (const player of state.players) {
    tiles.set(player.id, 0)
    culture.set(player.id, 0)
  }
  for (const cell of state.cells) {
    if (!cell.owner) continue
    tiles.set(cell.owner, (tiles.get(cell.owner) ?? 0) + 1)
    culture.set(cell.owner, (culture.get(cell.owner) ?? 0) + (cell.cultures[cell.owner] ?? 0))
  }
  return state.players
    .map((player) => {
      const owned = tiles.get(player.id) ?? 0
      return {
        id: player.id,
        name: player.name,
        color: player.color,
        alive: player.alive,
        tiles: owned,
        avgCulture: owned > 0 ? (culture.get(player.id) ?? 0) / owned : 0,
        income: state.incomes[player.id] ?? 0,
        kills: player.kills,
        bot: player.bot,
      }
    })
    .sort((a, b) => b.tiles - a.tiles || b.avgCulture - a.avgCulture || a.name.localeCompare(b.name))
}

export function createGame(options: CreateGameOptions = {}): GameState {
  const cols = options.cols ?? GRID_COLS
  const rows = options.rows ?? GRID_ROWS
  const rng = mulberry32(options.seed ?? (Date.now() % 1_000_000) + 1)
  const cells: Cell[] = Array.from({ length: cols * rows }, () => ({
    owner: null,
    cultures: {},
    building: null,
    trail: null,
    everOwned: false,
  }))
  const human = makePlayer('you', HUMAN_NAME, HUMAN_COLOR, false, options.startingMoney ?? HUMAN_STARTING_MONEY, 0, rng)
  const state: GameState = {
    cols,
    rows,
    cells,
    players: [human],
    humanId: human.id,
    time: 0,
    cultureAcc: 0,
    pulse: 0,
    rng,
    events: [],
    incomes: {},
    winnerId: null,
  }

  if (options.humanTerritory) {
    human.x = options.humanStart?.x ?? options.humanTerritory[0]?.x ?? 1
    human.y = options.humanStart?.y ?? options.humanTerritory[0]?.y ?? 1
    human.dir = options.humanDir ?? Dir.Right
    paintList(state, human, options.humanTerritory)
  } else {
    const size = options.startingSize ?? STARTING_TERRITORY_SIZE
    const start = options.humanStart ?? {
      x: Math.floor(cols * 0.34),
      y: Math.floor(rows * 0.5),
    }
    const left = clamp(start.x - Math.floor(size / 2), 2, Math.max(2, cols - size - 2))
    const top = clamp(start.y - Math.floor(size / 2), 2, Math.max(2, rows - size - 2))
    placeSquare(state, human, left, top, size)
    if (options.humanDir) human.dir = options.humanDir
    if (options.humanStart) {
      human.x = options.humanStart.x
      human.y = options.humanStart.y
    }
  }

  const botCount = options.botCount ?? BOT_COUNT
  const anchors = [
    [0.14, 0.2],
    [0.14, 0.78],
    [0.84, 0.2],
    [0.84, 0.78],
    [0.62, 0.28],
    [0.62, 0.72],
    [0.4, 0.16],
    [0.4, 0.84],
  ]
  const size = options.startingSize ?? STARTING_TERRITORY_SIZE
  for (let i = 0; i < botCount; i++) {
    const roster = BOT_ROSTER[i % BOT_ROSTER.length]
    const bot = makePlayer(
      `bot-${i}`,
      roster.name,
      roster.color,
      true,
      BOT_STARTING_MONEY,
      i + 1,
      rng,
    )
    state.players.push(bot)
    const anchor = anchors[i % anchors.length]
    let left = clamp(Math.floor(anchor[0] * cols) - Math.floor(size / 2), 2, Math.max(2, cols - size - 2))
    let top = clamp(Math.floor(anchor[1] * rows) - Math.floor(size / 2), 2, Math.max(2, rows - size - 2))
    if (!squareFits(state, left, top, size, 1)) {
      const spot = findOpenSquare(state, size)
      if (!spot) {
        state.players.pop()
        continue
      }
      left = spot.x
      top = spot.y
    }
    placeSquare(state, bot, left, top, size)
  }

  refreshIncome(state)
  return state
}

const FAIR_ANCHORS: readonly (readonly [number, number])[] = [
  [0.16, 0.2],
  [0.84, 0.2],
  [0.16, 0.8],
  [0.84, 0.8],
  [0.5, 0.16],
  [0.5, 0.84],
  [0.32, 0.5],
  [0.68, 0.5],
  [0.32, 0.34],
  [0.68, 0.66],
]

/** A match whose seats are the real players (and optional bots), spread fairly. */
export function createMatch(options: {
  seats: readonly MatchSeat[]
  seed?: number
  cols?: number
  rows?: number
  startingSize?: number
}): GameState {
  const cols = options.cols ?? GRID_COLS
  const rows = options.rows ?? GRID_ROWS
  const rng = mulberry32(options.seed ?? (Date.now() % 1_000_000) + 1)
  const cells: Cell[] = Array.from({ length: cols * rows }, () => ({
    owner: null,
    cultures: {},
    building: null,
    trail: null,
    everOwned: false,
  }))
  const players = options.seats.map((seat, index) =>
    makePlayer(
      seat.id,
      seat.name,
      seat.color,
      seat.bot,
      seat.money ?? (seat.bot ? BOT_STARTING_MONEY : HUMAN_STARTING_MONEY),
      index,
      rng,
    ),
  )
  const human = players.find((player) => !player.bot) ?? players[0]
  const state: GameState = {
    cols,
    rows,
    cells,
    players,
    humanId: human?.id ?? '',
    time: 0,
    cultureAcc: 0,
    pulse: 0,
    rng,
    events: [],
    incomes: {},
    winnerId: null,
  }
  const size = options.startingSize ?? STARTING_TERRITORY_SIZE
  for (let i = 0; i < players.length; i++) {
    const player = players[i]
    const anchor = FAIR_ANCHORS[i % FAIR_ANCHORS.length]
    let left = clamp(Math.floor(anchor[0] * cols) - Math.floor(size / 2), 2, Math.max(2, cols - size - 2))
    let top = clamp(Math.floor(anchor[1] * rows) - Math.floor(size / 2), 2, Math.max(2, rows - size - 2))
    if (!squareFits(state, left, top, size, 1)) {
      const spot = findOpenSquare(state, size)
      if (!spot) {
        player.alive = false
        player.respawnAt = 0
        continue
      }
      left = spot.x
      top = spot.y
    }
    placeSquare(state, player, left, top, size)
  }
  refreshIncome(state)
  return state
}

function clamp(value: number, min: number, max: number): number {
  if (max < min) return min
  return Math.max(min, Math.min(max, value))
}
