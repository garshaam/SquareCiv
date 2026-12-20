import { CULTURE_INCREMENT_PCT, CULTURE_TICK_INTERVAL_MS } from './config'
import { NetClient, gameSocketUrl } from './client/net'
import {
  BUILDINGS,
  buildingCost,
  buildingDef,
  buildingForHotkey,
  formatSpeedPercent,
  previewEffect,
  type BuildingId,
} from './game/buildings'
import { totalCulture } from './game/culture'
import { DIR_GLYPH, Dir, headPoint, opposite, type Dir as DirValue } from './game/direction'
import { createGame, getCell, queueDirection, scoreboard, spawnAvailable, tryBuild, update } from './game/engine'
import type { GameState, Player } from './game/types'
import { poseAt, type PoseFrame } from './net/interp'
import type { ServerMessage } from './net/protocol'
import { applyNetSnap } from './net/snapshot'
import { drawGame, drawMinimap } from './render/draw'
import { iconSvg } from './render/icons'

const MOVE: Record<string, DirValue> = {
  KeyW: Dir.Up,
  ArrowUp: Dir.Up,
  KeyD: Dir.Right,
  ArrowRight: Dir.Right,
  KeyS: Dir.Down,
  ArrowDown: Dir.Down,
  KeyA: Dir.Left,
  ArrowLeft: Dir.Left,
}

const DPAD: Record<string, DirValue> = {
  up: Dir.Up,
  right: Dir.Right,
  down: Dir.Down,
  left: Dir.Left,
}

const INTERP_MS = 90

type Mode = 'gate' | 'lobby' | 'local' | 'online'

function must<T extends Element>(selector: string): T {
  const node = document.querySelector(selector)
  if (!node) throw new Error(`Missing ${selector}`)
  return node as T
}

function requiredContext(node: HTMLCanvasElement): CanvasRenderingContext2D {
  const context = node.getContext('2d')
  if (!context) throw new Error('Canvas unavailable')
  return context
}

const canvas = must<HTMLCanvasElement>('#view')
const minimap = must<HTMLCanvasElement>('#minimap')
const ctx = requiredContext(canvas)
const mapCtx = requiredContext(minimap)

const goldEl = must<HTMLElement>('#gold')
const incomeEl = must<HTMLElement>('#income')
const holdEl = must<HTMLElement>('#hold')
const clockEl = must<HTMLElement>('#clock')
const headingEl = must<HTMLElement>('#heading')
const roomEl = must<HTMLElement>('#room')
const ranksEl = must<HTMLElement>('#ranks')
const menuEl = must<HTMLElement>('#menu')
const menuTitle = must<HTMLElement>('#menu-title')
const menuCulture = must<HTMLElement>('#menu-culture')
const menuExisting = must<HTMLElement>('#menu-existing')
const menuGrid = must<HTMLElement>('#menu-grid')
const menuDetail = must<HTMLElement>('#menu-detail')
const toastEl = must<HTMLElement>('#toast')
const deathEl = must<HTMLElement>('#death')
const muteEl = must<HTMLButtonElement>('#mute')
const gateError = must<HTMLElement>('#gate-error')
const lobbyError = must<HTMLElement>('#lobby-error')
const lobbyCodeEl = must<HTMLElement>('#lobby-code')
const lobbyPlayersEl = must<HTMLElement>('#lobby-players')
const fillBotsEl = must<HTMLInputElement>('#fill-bots')
const startMatchEl = must<HTMLButtonElement>('#start-match')
const lobbyWaitEl = must<HTMLElement>('#lobby-wait')
const nameInput = must<HTMLInputElement>('#player-name')
const codeInput = must<HTMLInputElement>('#join-code')
const restartEl = must<HTMLButtonElement>('#restart')
const rematchEl = must<HTMLButtonElement>('#rematch')
const toLobbyEl = must<HTMLButtonElement>('#to-lobby')
const leaveMatchEl = must<HTMLButtonElement>('#leave-match')

let mode: Mode = 'gate'
let state: GameState = createGame({ cols: 16, rows: 12, botCount: 0, seed: 1 })
let myId = 'you'
let hostId = ''
let roomCode = ''
let net: NetClient | null = null
let connecting: Promise<boolean> | null = null
let lastSeq = -1
let snapLocalAt = 0
let onlineReady = false
const poseFrames: PoseFrame[] = []
const snapInbox: Extract<ServerMessage, { type: 'snap' }>[] = []
let renderingLobby = false

let brush: BuildingId | null = null
const held = new Set<string>()
let lastMove: string | null = null
let paused = false
let selected: { x: number; y: number } | null = null
let detailId: BuildingId = 'mint'
let toastText = ''
let toastUntil = 0
let shake = 0
let viewW = window.innerWidth
let viewH = window.innerHeight
let cellSize = 28
let camX = 8
let camY = 6

let audio: AudioContext | null = null
let muted = false
try {
  muted = localStorage.getItem('square-civ-mute') === '1'
  const savedName = localStorage.getItem('square-civ-name')
  if (savedName) nameInput.value = savedName
} catch {
  muted = false
}

function paintMute(): void {
  muteEl.textContent = muted ? 'Sound off' : 'Sound on'
  muteEl.setAttribute('aria-pressed', muted ? 'true' : 'false')
}

function ensureAudio(): void {
  if (audio || muted) return
  const Ctx = window.AudioContext
  if (!Ctx) return
  audio = new Ctx()
  if (audio.state === 'suspended') void audio.resume()
}

function tone(freq: number, dur: number, type: OscillatorType = 'triangle'): void {
  if (muted || !audio) return
  const osc = audio.createOscillator()
  const gain = audio.createGain()
  osc.type = type
  osc.frequency.value = freq
  gain.gain.value = 0.035
  gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + dur)
  osc.connect(gain).connect(audio.destination)
  osc.start()
  osc.stop(audio.currentTime + dur)
}

function showToast(text: string, ms = 2400): void {
  toastText = text
  toastUntil = performance.now() + ms
}

function formatPct(value: number): string {
  const rounded = Math.round(value * 10) / 10
  return Number.isInteger(rounded) ? `${rounded}%` : `${rounded.toFixed(1)}%`
}

function formatGold(value: number): string {
  return Math.floor(value).toLocaleString('en-US')
}

function playerName(): string {
  return nameInput.value
}

function rememberName(): void {
  try {
    localStorage.setItem('square-civ-name', nameInput.value.trim())
  } catch {
    /* private mode */
  }
}

function me(): Player {
  return state.players.find((player) => player.id === state.humanId) ?? state.players[0]
}

function setMode(next: Mode): void {
  mode = next
  document.body.classList.toggle('in-gate', next === 'gate')
  document.body.classList.toggle('in-lobby', next === 'lobby')
  document.body.classList.toggle('in-play', next === 'local' || next === 'online')
  if (next !== 'local') {
    paused = false
    document.body.classList.remove('paused')
  }
  document.title = roomCode && (next === 'lobby' || next === 'online') ? `Square Civ · ${roomCode}` : 'Square Civ'
}

function simNow(): number {
  if (mode !== 'online') return state.time
  return state.time + Math.min(500, Math.max(0, performance.now() - snapLocalAt))
}

function sendDir(dir: DirValue): void {
  if (mode === 'online') net?.send({ type: 'dir', dir })
  else if (mode === 'local') queueDirection(state, state.humanId, dir)
}

function syncQueue(): void {
  if (!lastMove || !held.has(lastMove)) return
  const dir = MOVE[lastMove]
  if (dir !== undefined) sendDir(dir)
}

function resize(): void {
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  viewW = window.innerWidth
  viewH = window.innerHeight
  canvas.width = Math.floor(viewW * dpr)
  canvas.height = Math.floor(viewH * dpr)
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  cellSize = Math.max(18, Math.min(42, viewW / 32))
}

function pick(clientX: number, clientY: number): { x: number; y: number } | null {
  const rect = canvas.getBoundingClientRect()
  const x = clientX - rect.left
  const y = clientY - rect.top
  const wx = camX + (x - viewW / 2) / cellSize
  const wy = camY + (y - viewH / 2) / cellSize
  const cx = Math.floor(wx)
  const cy = Math.floor(wy)
  if (cx < 0 || cy < 0 || cx >= state.cols || cy >= state.rows) return null
  return { x: cx, y: cy }
}

function clearBuild(): void {
  brush = null
  selected = null
}

function placeBrush(x: number, y: number): void {
  if (!brush) return
  const human = me()
  if (!human.alive) return
  const cell = getCell(state, x, y)
  if (cell.owner !== human.id) return
  if (human.money < buildingCost(brush)) {
    showToast(`${buildingCost(brush)}`)
    tone(160, 0.09, 'sawtooth')
    return
  }
  if (mode === 'online') {
    if (!net?.isOpen) return
    net.send({ type: 'build', x, y, building: brush })
  } else if (!tryBuild(state, human.id, x, y, brush)) {
    return
  }
  // The next building needs a new tile click, so a hotkey cannot replace this one.
  if (selected?.x === x && selected.y === y) selected = null
}

function armBrush(id: BuildingId): void {
  if (mode !== 'local' && mode !== 'online') return
  brush = id
  detailId = id
  if (selected) placeBrush(selected.x, selected.y)
}

function flushEvents(): void {
  const mine = state.humanId
  for (const event of state.events) {
    if (event.playerId !== mine) continue
    showToast(event.text)
    if (event.type === 'death') {
      shake = 1
      tone(96, 0.28, 'sawtooth')
    } else if (event.type === 'capture') tone(523, 0.12)
    else if (event.type === 'build') tone(690, 0.09)
    else if (event.type === 'eliminate') tone(784, 0.1)
    else if (event.type === 'respawn') tone(392, 0.12)
  }
  state.events.length = 0
}

function selectionHolds(): void {
  if (!selected) return
  const human = me()
  if (!human?.alive || getCell(state, selected.x, selected.y).owner !== human.id) selected = null
}

function syncHud(): void {
  const human = me()
  const rows = scoreboard(state)
  const mine = rows.find((row) => row.id === human.id)
  const nowGame = simNow()
  goldEl.textContent = formatGold(human.money)
  const income = state.incomes[human.id] ?? 0
  incomeEl.textContent = `+${income.toFixed(income >= 10 ? 1 : 2)}/s`
  holdEl.textContent = `${mine?.tiles ?? 0} · ${formatPct(mine?.avgCulture ?? 0)} · ${formatSpeedPercent(human.speed)}`
  const cultureAcc = state.cultureAcc + (mode === 'online' ? Math.min(500, Math.max(0, performance.now() - snapLocalAt)) : 0)
  const remain = Math.max(0, CULTURE_TICK_INTERVAL_MS - cultureAcc)
  const secs = Math.ceil(remain / 1000)
  clockEl.textContent = `+${CULTURE_INCREMENT_PCT}% ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`
  const want = lastMove && held.has(lastMove) ? MOVE[lastMove] : null
  roomEl.textContent = mode === 'online' && roomCode ? `Room ${roomCode}` : ''
  if (state.winnerId) headingEl.textContent = ''
  else if (!human.alive && nowGame >= human.respawnAt && !spawnAvailable(state)) headingEl.textContent = 'No spawn'
  else if (!human.alive) headingEl.textContent = 'Out'
  else if (human.queued === null && human.trail.length === 0) headingEl.textContent = 'Home'
  else if (want != null && want === opposite(human.dir)) headingEl.textContent = 'No reverse'
  else if (want != null && want !== human.dir) headingEl.textContent = `${DIR_GLYPH[human.dir]} ${DIR_GLYPH[want]}`
  else headingEl.textContent = DIR_GLYPH[human.dir]

  ranksEl.replaceChildren()
  for (const row of rows) {
    const item = document.createElement('li')
    if (row.id === human.id) item.classList.add('you')
    if (!row.alive) item.classList.add('down')
    const swatch = document.createElement('i')
    swatch.className = 'swatch'
    swatch.style.background = row.color
    const name = document.createElement('span')
    name.textContent = row.name
    const count = document.createElement('span')
    count.className = 'count'
    count.textContent = String(row.tiles)
    const avg = document.createElement('span')
    avg.className = 'avg'
    avg.textContent = formatPct(row.avgCulture)
    item.append(swatch, name, count, avg)
    ranksEl.append(item)
  }

  if (!human.alive && !state.winnerId) {
    deathEl.replaceChildren()
    const title = document.createElement('div')
    title.textContent = human.lastDeath || 'Eliminated'
    const sub = document.createElement('span')
    if (human.departed) sub.textContent = 'Left'
    else if (nowGame >= human.respawnAt && !spawnAvailable(state)) sub.textContent = 'No spawn'
    else sub.textContent = `${Math.max(0, (human.respawnAt - nowGame) / 1000).toFixed(1)}s`
    deathEl.append(title, sub)
    deathEl.style.display = 'block'
  } else {
    deathEl.style.display = 'none'
  }

  const outcome = must<HTMLElement>('#outcome')
  const online = mode === 'online'
  const host = online && myId === hostId
  restartEl.hidden = online
  rematchEl.hidden = !host
  toLobbyEl.hidden = !host
  leaveMatchEl.hidden = !online
  if (state.winnerId) {
    const winner = state.players.find((player) => player.id === state.winnerId)
    must<HTMLElement>('#outcome-title').textContent = state.winnerId === human.id ? 'Victory' : 'Defeat'
    const who = winner?.name ?? ''
    must<HTMLElement>('#outcome-body').textContent = online && !host ? `${who}. The host can rematch or return to the lobby.` : who
    outcome.hidden = false
  } else {
    outcome.hidden = true
  }

  const now = performance.now()
  if (now < toastUntil && toastText) {
    toastEl.textContent = toastText
    toastEl.classList.add('show')
  } else {
    toastEl.classList.remove('show')
  }
}

function syncMenu(): void {
  const open = brush !== null || selected !== null
  menuEl.classList.toggle('open', open)
  menuEl.setAttribute('aria-hidden', open ? 'false' : 'true')
  document.body.classList.toggle('building', open)
  if (!open) return
  const shown = detailId
  const def = buildingDef(shown)
  const human = me()
  const culture = selected ? (getCell(state, selected.x, selected.y).cultures[human.id] ?? 0) : 100
  menuTitle.textContent = selected ? `${selected.x}, ${selected.y}` : def.name
  must<HTMLElement>('#menu-kicker').textContent = brush ? 'Brush' : 'Tile'
  menuCulture.replaceChildren()
  if (!selected) {
    menuExisting.textContent = ''
  } else {
    const cell = getCell(state, selected.x, selected.y)
    const listed = { ...cell.cultures }
    if (cell.owner && listed[cell.owner] == null) listed[cell.owner] = 0
    const entries = Object.entries(listed).sort((a, b) => b[1] - a[1])
    const colorOf = new Map(state.players.map((player) => [player.id, player.color]))
    for (const [id, pct] of entries) {
      const row = document.createElement('div')
      row.className = 'cult-row'
      const swatch = document.createElement('i')
      swatch.className = 'swatch'
      swatch.style.background = colorOf.get(id) ?? '#9aa'
      const name = document.createElement('span')
      name.textContent = state.players.find((player) => player.id === id)?.name ?? id
      const value = document.createElement('span')
      value.textContent = formatPct(pct)
      const track = document.createElement('div')
      track.className = 'track'
      const fill = document.createElement('span')
      fill.style.width = `${Math.max(0, Math.min(100, pct))}%`
      fill.style.background = colorOf.get(id) ?? '#9aa'
      track.append(fill)
      row.append(swatch, name, value, track)
      menuCulture.append(row)
    }
    const neutral = Math.max(0, 100 - totalCulture(cell.cultures))
    if (neutral > 0.05) {
      const row = document.createElement('div')
      row.className = 'cult-row'
      const swatch = document.createElement('i')
      swatch.className = 'swatch'
      swatch.style.background = '#6d675d'
      const name = document.createElement('span')
      name.textContent = 'Unclaimed'
      const value = document.createElement('span')
      value.textContent = formatPct(neutral)
      row.append(swatch, name, value)
      menuCulture.append(row)
    }
    menuExisting.textContent = cell.building ? buildingDef(cell.building).name : 'Empty'
  }

  for (const button of menuGrid.querySelectorAll<HTMLButtonElement>('button')) {
    const id = button.dataset.build as BuildingId
    button.classList.toggle('poor', human.money < buildingCost(id))
    button.classList.toggle('on', id === brush)
  }

  const preview = previewEffect(shown, selected ? culture : 100)
  menuDetail.replaceChildren()
  const title = document.createElement('p')
  const name = document.createElement('strong')
  name.textContent = `${def.name} · ${buildingCost(shown)}`
  title.append(name)
  const blurb = document.createElement('p')
  blurb.textContent = def.blurb
  const zero = document.createElement('p')
  zero.textContent = `0% culture: ${preview.atZero}`
  const full = document.createElement('p')
  full.textContent = `100% culture: ${preview.atFull}`
  menuDetail.append(title, blurb, zero, full)
  if (selected) {
    const here = document.createElement('p')
    here.textContent = `This tile: ${preview.atCulture}`
    menuDetail.append(here)
  }
}

function showLobby(message: Extract<ServerMessage, { type: 'lobby' }>): void {
  if (message.lobby.phase !== 'lobby') {
    hostId = message.lobby.hostId
    roomCode = message.lobby.code
    myId = message.you
    if (mode === 'lobby') lobbyWaitEl.textContent = 'Starting...'
    return
  }
  myId = message.you
  hostId = message.lobby.hostId
  roomCode = message.lobby.code
  onlineReady = false
  lastSeq = -1
  poseFrames.length = 0
  snapInbox.length = 0
  setMode('lobby')
  lobbyCodeEl.textContent = message.lobby.code
  lobbyError.textContent = ''
  const host = message.lobby.hostId === message.you
  renderingLobby = true
  fillBotsEl.checked = message.lobby.fillBots
  fillBotsEl.disabled = !host
  fillBotsEl.closest('label')?.classList.toggle('locked', !host)
  renderingLobby = false
  startMatchEl.hidden = !host
  lobbyWaitEl.hidden = host
  lobbyWaitEl.textContent = 'Waiting for the host to start.'
  lobbyPlayersEl.replaceChildren()
  for (const player of message.lobby.players) {
    const item = document.createElement('li')
    if (!player.connected) item.classList.add('down')
    const swatch = document.createElement('i')
    swatch.className = 'swatch'
    swatch.style.background = player.color
    const name = document.createElement('span')
    const tags = [player.id === message.you ? 'you' : '', player.id === message.lobby.hostId ? 'host' : ''].filter(Boolean)
    name.textContent = tags.length > 0 ? `${player.name} · ${tags.join(' · ')}` : player.name
    item.append(swatch, name)
    lobbyPlayersEl.append(item)
  }
}

function applySnap(message: Extract<ServerMessage, { type: 'snap' }>): void {
  myId = message.you
  hostId = message.hostId
  roomCode = message.room
  const result = applyNetSnap(onlineReady ? state : null, message.snap, lastSeq, message.you)
  if (!result.applied) return
  state = result.state
  lastSeq = result.lastSeq
  onlineReady = true
  snapLocalAt = performance.now()
  if (poseFrames.length > 0 && message.snap.time + 1 < poseFrames[poseFrames.length - 1].time) poseFrames.length = 0
  const recenter = poseFrames.length === 0
  poseFrames.push({
    time: message.snap.time,
    players: message.snap.players.map((player) => ({
      id: player.id,
      x: player.x,
      y: player.y,
      dir: player.dir,
      progress: player.progress,
      alive: player.alive,
    })),
  })
  if (poseFrames.length > 40) poseFrames.shift()
  if (mode !== 'online') {
    brush = null
    selected = null
    setMode('online')
    showToast(`Room ${roomCode}`, 1800)
  }
  if (recenter) {
    const head = headPoint(me())
    camX = head.x + 0.5
    camY = head.y + 0.5
  }
}

function renderInterp(now: number): void {
  const time = state.time + (now - snapLocalAt) - INTERP_MS
  for (const player of state.players) {
    const pose = poseAt(poseFrames, time, player.id)
    if (!pose || !player.alive) continue
    player.x = pose.x
    player.y = pose.y
    player.progress = 0
    player.dir = (pose.dir === 0 || pose.dir === 1 || pose.dir === 2 || pose.dir === 3 ? pose.dir : player.dir) as DirValue
  }
}

function onServer(message: ServerMessage): void {
  if (message.type === 'error') {
    if (mode === 'online' || mode === 'local') showToast(message.message)
    else if (mode === 'lobby') lobbyError.textContent = message.message
    else gateError.textContent = message.message
    return
  }
  if (message.type === 'lobby') {
    showLobby(message)
    return
  }
  if (mode === 'gate') return
  snapInbox.push(message)
}

function onSocketClose(): void {
  net = null
  if (mode === 'gate') return
  onlineReady = false
  poseFrames.length = 0
  snapInbox.length = 0
  roomCode = ''
  setMode('gate')
  gateError.textContent = 'Disconnected.'
}

async function ensureNet(): Promise<boolean> {
  if (net?.isOpen) return true
  if (connecting) return connecting
  connecting = (async () => {
    const client = new NetClient(onServer, onSocketClose)
    try {
      await client.connect(gameSocketUrl())
    } catch {
      gateError.textContent = 'Cannot reach the game server. Start it with npm run server. Offline play still works.'
      return false
    }
    net = client
    return true
  })()
  try {
    return await connecting
  } finally {
    connecting = null
  }
}

function enterLocal(): void {
  rememberName()
  roomCode = ''
  myId = 'you'
  hostId = ''
  onlineReady = false
  poseFrames.length = 0
  snapInbox.length = 0
  state = createGame()
  brush = null
  selected = null
  detailId = 'mint'
  paused = false
  const origin = headPoint(state.players[0])
  camX = origin.x + 0.5
  camY = origin.y + 0.5
  setMode('local')
  showToast('R T Y / F G H', 2200)
}

function leaveOnline(): void {
  net?.send({ type: 'leave' })
  onlineReady = false
  poseFrames.length = 0
  snapInbox.length = 0
  roomCode = ''
  setMode('gate')
  gateError.textContent = ''
}

function frame(now: number): void {
  const dt = Math.min(100, now - last)
  last = now
  if (snapInbox.length > 0) {
    const batch = snapInbox.splice(0, snapInbox.length)
    for (const message of batch) applySnap(message)
  }
  if (mode === 'local') {
    if (!paused) update(state, dt)
  } else if (mode === 'online') {
    renderInterp(now)
  }
  if (mode === 'local' || mode === 'online') {
    flushEvents()
    selectionHolds()
    const human = me()
    const head = headPoint(human)
    camX += (head.x + 0.5 - camX) * Math.min(1, dt / 90)
    camY += (head.y + 0.5 - camY) * Math.min(1, dt / 90)
    shake = Math.max(0, shake - dt / 260)
    drawGame(ctx, state, {
      x: camX,
      y: camY,
      cellSize,
      width: viewW,
      height: viewH,
      selected,
      shakeX: Math.sin(state.time * 0.05) * shake * 8,
      shakeY: Math.cos(state.time * 0.07) * shake * 6,
    })
    drawMinimap(mapCtx, state, { x: camX, y: camY, cellSize, width: viewW, height: viewH })
    syncHud()
    syncMenu()
  }
  requestAnimationFrame(frame)
}

for (const building of BUILDINGS) {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'build-btn'
  button.dataset.build = building.id
  button.title = building.blurb
  button.innerHTML = `<span class="key">${building.keyLabel}</span>${iconSvg(building.id)}<span class="name">${building.name}</span><span class="price">${buildingCost(building.id)}</span>`
  button.addEventListener('mouseenter', () => {
    detailId = building.id
  })
  button.addEventListener('focus', () => {
    detailId = building.id
  })
  button.addEventListener('click', () => armBrush(building.id))
  menuGrid.append(button)
}

must<HTMLButtonElement>('#menu-close').addEventListener('click', () => {
  clearBuild()
})

canvas.addEventListener('click', (event) => {
  if (mode !== 'local' && mode !== 'online') return
  ensureAudio()
  const cell = pick(event.clientX, event.clientY)
  const human = me()
  if (!cell || !human.alive || getCell(state, cell.x, cell.y).owner !== human.id) {
    clearBuild()
    return
  }
  selected = cell
  if (!brush && getCell(state, cell.x, cell.y).building) detailId = getCell(state, cell.x, cell.y).building ?? detailId
  if (brush) placeBrush(cell.x, cell.y)
})

canvas.addEventListener('contextmenu', (event) => event.preventDefault())

function typingTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement
}

window.addEventListener('keydown', (event) => {
  if (typingTarget(event.target)) return
  const move = MOVE[event.code]
  if (move !== undefined) {
    if (mode !== 'local' && mode !== 'online') return
    event.preventDefault()
    if (!event.repeat) {
      held.add(event.code)
      lastMove = event.code
      syncQueue()
      ensureAudio()
    }
    return
  }
  if (event.repeat) return
  if (event.code === 'Escape') {
    clearBuild()
    return
  }
  if (event.code === 'KeyP') {
    if (mode !== 'local') {
      if (mode === 'online') showToast('Pause is off online', 900)
      return
    }
    paused = !paused
    document.body.classList.toggle('paused', paused)
    showToast(paused ? 'Paused' : '', 800)
    return
  }
  const building = buildingForHotkey(event.code)
  if (building) armBrush(building)
})

window.addEventListener('keyup', (event) => {
  if (MOVE[event.code] === undefined) return
  held.delete(event.code)
  if (lastMove !== event.code) return
  lastMove = null
  for (const code of held) {
    if (MOVE[code] !== undefined) lastMove = code
  }
  syncQueue()
})

muteEl.addEventListener('click', () => {
  muted = !muted
  try {
    localStorage.setItem('square-civ-mute', muted ? '1' : '0')
  } catch {
    /* private mode */
  }
  paintMute()
  if (!muted) ensureAudio()
})

for (const button of must<HTMLElement>('#dpad').querySelectorAll<HTMLButtonElement>('button')) {
  const dir = DPAD[button.dataset.dir ?? '']
  if (dir === undefined) continue
  button.addEventListener('pointerdown', (event) => {
    event.preventDefault()
    sendDir(dir)
    ensureAudio()
  })
}

must<HTMLFormElement>('#gate-form').addEventListener('submit', (event) => {
  event.preventDefault()
  if (document.activeElement === codeInput) void joinLobby()
  else void createLobby()
})

must<HTMLButtonElement>('#join-lobby').addEventListener('click', () => {
  void joinLobby()
})

must<HTMLButtonElement>('#solo').addEventListener('click', () => {
  enterLocal()
})

async function createLobby(): Promise<void> {
  rememberName()
  gateError.textContent = 'Connecting...'
  if (!(await ensureNet())) return
  gateError.textContent = ''
  net?.send({ type: 'create', name: playerName() })
}

async function joinLobby(): Promise<void> {
  rememberName()
  const code = codeInput.value.trim()
  if (!code) {
    gateError.textContent = 'Enter a 3-digit code.'
    return
  }
  gateError.textContent = 'Connecting...'
  if (!(await ensureNet())) return
  gateError.textContent = ''
  net?.send({ type: 'join', name: playerName(), code })
}

fillBotsEl.addEventListener('change', () => {
  if (renderingLobby) return
  net?.send({ type: 'fill', on: fillBotsEl.checked })
})

startMatchEl.addEventListener('click', () => {
  net?.send({ type: 'start' })
})

must<HTMLButtonElement>('#lobby-leave').addEventListener('click', () => {
  leaveOnline()
})

restartEl.addEventListener('click', () => {
  if (mode !== 'local') return
  enterLocal()
})

rematchEl.addEventListener('click', () => {
  net?.send({ type: 'rematch' })
})

toLobbyEl.addEventListener('click', () => {
  net?.send({ type: 'lobby' })
})

leaveMatchEl.addEventListener('click', () => {
  leaveOnline()
})

window.addEventListener('resize', resize)
window.addEventListener('blur', () => held.clear())

paintMute()
resize()
setMode('gate')
let last = performance.now()
requestAnimationFrame(frame)
