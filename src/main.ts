import { CULTURE_INCREMENT_PCT, CULTURE_TICK_INTERVAL_MS } from './config'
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

let state = createGame()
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
const origin = headPoint(state.players[0])
let camX = origin.x + 0.5
let camY = origin.y + 0.5

let audio: AudioContext | null = null
let muted = false
try {
  muted = localStorage.getItem('square-civ-mute') === '1'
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

function syncQueue(): void {
  if (!lastMove || !held.has(lastMove)) return
  const dir = MOVE[lastMove]
  if (dir !== undefined) queueDirection(state, 'you', dir)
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
  const human = state.players[0]
  if (!human.alive) return
  const cell = getCell(state, x, y)
  if (cell.owner !== 'you') return
  if (human.money < buildingCost(brush)) {
    showToast(`Need ${buildingCost(brush)} gold`)
    tone(160, 0.09, 'sawtooth')
    return
  }
  tryBuild(state, 'you', x, y, brush)
}

function armBrush(id: BuildingId): void {
  brush = id
  detailId = id
  if (selected) placeBrush(selected.x, selected.y)
}

function flushEvents(): void {
  for (const event of state.events) {
    if (event.playerId !== 'you') continue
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
  const human = state.players[0]
  if (!human.alive || getCell(state, selected.x, selected.y).owner !== 'you') selected = null
}

function syncHud(): void {
  const human = state.players[0]
  const rows = scoreboard(state)
  const mine = rows.find((row) => row.id === 'you')
  goldEl.textContent = formatGold(human.money)
  const income = state.incomes.you ?? 0
  incomeEl.textContent = `+${income.toFixed(income >= 10 ? 1 : 2)}/s`
  holdEl.textContent = `${mine?.tiles ?? 0} tiles · ${formatPct(mine?.avgCulture ?? 0)} culture · ${formatSpeedPercent(human.speed)}`
  const remain = Math.max(0, CULTURE_TICK_INTERVAL_MS - state.cultureAcc)
  const secs = Math.ceil(remain / 1000)
  clockEl.textContent = `Culture +${CULTURE_INCREMENT_PCT}% in ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`
  const want = lastMove && held.has(lastMove) ? MOVE[lastMove] : null
  if (state.winnerId) headingEl.textContent = 'Game over'
  else if (!human.alive && state.time >= human.respawnAt && !spawnAvailable(state)) {
    headingEl.textContent = 'Waiting for open land'
  } else if (!human.alive) headingEl.textContent = 'Respawning'
  else if (human.queued === null && human.trail.length === 0) {
    headingEl.textContent = `In home · press a key to leave`
  }
  else if (want != null && want === opposite(human.dir)) headingEl.textContent = `${DIR_GLYPH[human.dir]} · no reverse`
  else if (want != null && want !== human.dir) headingEl.textContent = `${DIR_GLYPH[human.dir]} then ${DIR_GLYPH[want]}`
  else headingEl.textContent = `Heading ${DIR_GLYPH[human.dir]}`

  ranksEl.replaceChildren()
  for (const row of rows) {
    const item = document.createElement('li')
    if (row.id === 'you') item.classList.add('you')
    if (!row.alive) item.classList.add('down')
    const swatch = document.createElement('i')
    swatch.className = 'swatch'
    swatch.style.background = row.color
    const name = document.createElement('span')
    name.textContent = row.alive ? row.name : `${row.name} down`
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
    if (state.time >= human.respawnAt && !spawnAvailable(state)) sub.textContent = 'Waiting for open land'
    else sub.textContent = `Respawn in ${Math.max(0, (human.respawnAt - state.time) / 1000).toFixed(1)}s`
    deathEl.append(title, sub)
    deathEl.style.display = 'block'
  } else {
    deathEl.style.display = 'none'
  }

  const outcome = must<HTMLElement>('#outcome')
  if (state.winnerId) {
    const winner = state.players.find((player) => player.id === state.winnerId)
    must<HTMLElement>('#outcome-title').textContent = state.winnerId === 'you' ? 'Victory' : 'Defeat'
    must<HTMLElement>('#outcome-body').textContent =
      state.winnerId === 'you'
        ? 'You hold the field. Nobody else can respawn.'
        : `${winner?.name ?? 'Someone'} holds the field. No spawn remains.`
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
  const culture = selected ? (getCell(state, selected.x, selected.y).cultures.you ?? 0) : 100
  menuTitle.textContent = selected ? `${selected.x}, ${selected.y}` : def.name
  must<HTMLElement>('#menu-kicker').textContent = brush ? `Brush · ${buildingDef(brush).name}` : 'Your tile'
  menuCulture.replaceChildren()
  if (!selected) {
    menuExisting.textContent = 'Click tiles you own.'
  } else {
    const cell = getCell(state, selected.x, selected.y)
  const entries = Object.entries(cell.cultures).sort((a, b) => b[1] - a[1])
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
    button.classList.toggle('poor', state.players[0].money < buildingCost(id))
    button.classList.toggle('on', id === brush)
  }

  const preview = previewEffect(shown, selected ? culture : 100)
  menuDetail.replaceChildren()
  const title = document.createElement('p')
  const name = document.createElement('strong')
  name.textContent = `${def.name} · ${buildingCost(shown)}`
  title.append(name)
  const effect = document.createElement('p')
  effect.textContent = selected ? preview.scaledLabel : preview.baseLabel
  menuDetail.append(title, effect)
}

function frame(now: number): void {
  const dt = Math.min(100, now - last)
  last = now
  if (!paused) update(state, dt)
  flushEvents()
  selectionHolds()
  const human = state.players[0]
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
  requestAnimationFrame(frame)
}

for (const building of BUILDINGS) {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'build-btn'
  button.dataset.build = building.id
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
  ensureAudio()
  const cell = pick(event.clientX, event.clientY)
  const human = state.players[0]
  if (!cell || !human.alive || getCell(state, cell.x, cell.y).owner !== 'you') {
    clearBuild()
    return
  }
  selected = cell
  if (!brush && getCell(state, cell.x, cell.y).building) detailId = getCell(state, cell.x, cell.y).building ?? detailId
  if (brush) placeBrush(cell.x, cell.y)
})

canvas.addEventListener('contextmenu', (event) => event.preventDefault())

window.addEventListener('keydown', (event) => {
  const move = MOVE[event.code]
  if (move !== undefined) {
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
    paused = !paused
    document.body.classList.toggle('paused', paused)
    showToast(paused ? 'Paused' : 'Resumed', 1200)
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
    queueDirection(state, 'you', dir)
    ensureAudio()
  })
}

window.addEventListener('resize', resize)
window.addEventListener('blur', () => held.clear())

paintMute()
resize()
must<HTMLButtonElement>('#restart').addEventListener('click', () => {
  state = createGame()
  brush = null
  selected = null
  detailId = 'mint'
  paused = false
  document.body.classList.remove('paused')
  const origin = headPoint(state.players[0])
  camX = origin.x + 0.5
  camY = origin.y + 0.5
})

showToast('WASD or arrows. R T Y F G H selects a building, then click your tiles.', 6500)
let last = performance.now()
requestAnimationFrame(frame)
