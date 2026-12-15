import type { BuildingId } from '../game/buildings'
import type { Dir } from '../game/direction'
import type { BotBrain, Cell, GameState, Player } from '../game/types'
import type { NetCell, NetPlayer, NetSnap } from './protocol'

const DUMMY_BRAIN: BotBrain = {
  mode: 'wander',
  stage: 0,
  left: 0,
  side: 0,
  turn: 1,
  cooldown: 0,
  panic: 0,
  aggressive: false,
  lastBuild: 0,
}

const BUILDING_IDS = new Set<string>(['mint', 'trading-post', 'academy', 'fortress', 'barracks', 'beacon'])

export function cellSignature(cell: Cell): string {
  const cultures = Object.keys(cell.cultures)
    .sort()
    .map((id) => `${id}:${cell.cultures[id]}`)
    .join(',')
  return `${cell.owner ?? ''}|${cell.building ?? ''}|${cell.trail ?? ''}|${cell.everOwned ? 1 : 0}|${cultures}`
}

export function encodeCell(index: number, cell: Cell): NetCell {
  const cultures: Record<string, number> = {}
  for (const [id, value] of Object.entries(cell.cultures)) {
    if (value > 0) cultures[id] = value
  }
  return {
    i: index,
    o: cell.owner,
    b: cell.building,
    t: cell.trail,
    e: cell.everOwned,
    c: cultures,
  }
}

export function encodePlayer(player: Player): NetPlayer {
  const trail: number[] = []
  for (const point of player.trail) trail.push(point.x, point.y)
  return {
    id: player.id,
    name: player.name,
    color: player.color,
    bot: player.bot,
    alive: player.alive,
    departed: player.departed,
    x: player.x,
    y: player.y,
    dir: player.dir,
    queued: player.queued,
    progress: player.progress,
    speed: player.speed,
    trail,
    money: player.money,
    kills: player.kills,
    deaths: player.deaths,
    respawnAt: Number.isFinite(player.respawnAt) ? player.respawnAt : -1,
    calmUntil: player.calmUntil,
    lastDeath: player.lastDeath,
  }
}

function blankCell(): Cell {
  return { owner: null, cultures: {}, building: null, trail: null, everOwned: false }
}

function playerFromNet(net: NetPlayer): Player {
  const trail: { x: number; y: number }[] = []
  for (let i = 0; i + 1 < net.trail.length; i += 2) trail.push({ x: net.trail[i], y: net.trail[i + 1] })
  const dir = (net.dir === 0 || net.dir === 1 || net.dir === 2 || net.dir === 3 ? net.dir : 1) as Dir
  const queued = net.queued === 0 || net.queued === 1 || net.queued === 2 || net.queued === 3 ? (net.queued as Dir) : null
  return {
    id: net.id,
    name: net.name,
    color: net.color,
    bot: net.bot,
    alive: net.alive,
    departed: net.departed,
    x: net.x,
    y: net.y,
    dir,
    queued,
    progress: net.progress,
    speed: net.speed,
    trail,
    money: net.money,
    kills: net.kills,
    deaths: net.deaths,
    respawnAt: net.respawnAt < 0 ? Number.POSITIVE_INFINITY : net.respawnAt,
    calmUntil: net.calmUntil,
    lastDeath: net.lastDeath,
    brain: DUMMY_BRAIN,
  }
}

function writeCell(state: GameState, net: NetCell): void {
  if (net.i < 0 || net.i >= state.cells.length) return
  const building = net.b && BUILDING_IDS.has(net.b) ? (net.b as BuildingId) : null
  state.cells[net.i] = {
    owner: net.o,
    building,
    trail: net.t,
    everOwned: net.e,
    cultures: { ...net.c },
  }
}

function blankState(snap: NetSnap, humanId: string, rng: GameState['rng']): GameState {
  return {
    cols: snap.cols,
    rows: snap.rows,
    cells: Array.from({ length: snap.cols * snap.rows }, () => blankCell()),
    players: [],
    humanId,
    time: snap.time,
    cultureAcc: snap.cultureAcc,
    pulse: snap.pulse,
    rng,
    events: [],
    incomes: { ...snap.incomes },
    winnerId: snap.winnerId,
  }
}

export interface ApplyResult {
  state: GameState
  lastSeq: number
  applied: boolean
}

/**
 * Copy a server snapshot onto a view state.
 * A delta applies only when it chains from `lastSeq`. A full snapshot always replaces the board.
 */
export function applyNetSnap(state: GameState | null, snap: NetSnap, lastSeq: number, humanId: string): ApplyResult {
  const chained = snap.kind === 'delta' && state !== null && state.cols === snap.cols && state.rows === snap.rows && snap.base === lastSeq
  if (snap.kind === 'delta' && !chained) {
    return { state: state ?? blankState(snap, humanId, () => 0.5), lastSeq, applied: false }
  }
  const next = snap.kind === 'full' || !state ? blankState(snap, humanId, state?.rng ?? (() => 0.5)) : state
  next.humanId = humanId
  next.time = snap.time
  next.cultureAcc = snap.cultureAcc
  next.pulse = snap.pulse
  next.winnerId = snap.winnerId
  next.incomes = { ...snap.incomes }
  next.players = snap.players.map(playerFromNet)
  if (snap.kind === 'full') {
    next.cells = Array.from({ length: snap.cols * snap.rows }, () => blankCell())
    next.events = []
  }
  for (const cell of snap.cells) writeCell(next, cell)
  if (snap.events.length > 0) next.events.push(...snap.events)
  return { state: next, lastSeq: snap.seq, applied: true }
}
