import {
  BASE_INCOME_PER_TILE_PER_SECOND,
  BUILDING_STATS,
  CULTURE_INCREMENT_PCT,
  CULTURE_TICK_INTERVAL_MS,
} from './config'
import {
  BUILDINGS,
  buildingCost,
  buildingDef,
  buildingForHotkey,
  previewEffect,
  type BuildingId,
} from './game/buildings'
import { totalCulture } from './game/culture'
import { DIR_GLYPH, Dir, headPoint, opposite, type Dir as DirValue } from './game/direction'
import { guildAuraAmount, tileIncome, type EconomyConfig } from './game/economy'
import { createGame, getCell, queueDirection, scoreboard, tryBuild, update } from './game/engine'
import { drawGame, drawMinimap } from './render/draw'
import { iconSvg } from './render/icons'

const ECON: EconomyConfig = {
  baseIncomePerTile: BASE_INCOME_PER_TILE_PER_SECOND,
  marketBonus: BUILDING_STATS.market.bonus,
  mintPerSecond: BUILDING_STATS.mint.perSecond,
  guildAura: BUILDING_STATS.guild.aura,
}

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

const NEIGHBORS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const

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

const state = createGame()
const held = new Set<string>()
let lastMove: string | null = null
let paused = false
let selected: { x: number; y: number } | null = null
let detailId: BuildingId = 'market'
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

function ownedNeighbors(x: number, y: number): number {
  let count = 0
  for (const [dx, dy] of NEIGHBORS) {
    const nx = x + dx
    const ny = y + dy
    if (nx < 0 || ny < 0 || nx >= state.cols || ny >= state.rows) continue
    if (getCell(state, nx, ny).owner === 'you') count++
  }
  return count
}

function tileGold(x: number, y: number, building: BuildingId | null): number {
  let aura = 0
  for (const [dx, dy] of NEIGHBORS) {
    const nx = x + dx
    const ny = y + dy
    if (nx < 0 || ny < 0 || nx >= state.cols || ny >= state.rows) continue
    const neighbor = getCell(state, nx, ny)
    if (neighbor.owner === 'you' && neighbor.building === 'guild') {
      aura += guildAuraAmount(neighbor.cultures.you ?? 0, ECON)
    }
  }
  return tileIncome(
    {
      x,
      y,
      owner: 'you',
      culturePct: getCell(state, x, y).cultures.you ?? 0,
      building,
    },
    aura,
    ECON,
  )
}

function build(id: BuildingId): void {
  if (!selected) {
    showToast('Click a tile you own first')
    return
  }
  const human = state.players[0]
  if (!human.alive) return
  const cell = getCell(state, selected.x, selected.y)
  if (cell.owner !== 'you') {
    selected = null
    return
  }
  const cost = buildingCost(id)
  if (human.money < cost) {
    showToast(`Need ${cost} gold for ${buildingDef(id).name}`)
    tone(160, 0.09, 'sawtooth')
    return
  }
  tryBuild(state, 'you', selected.x, selected.y, id)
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
  const speedNote = human.alive && Math.abs(human.speed - 1) > 0.01 ? ` · ×${human.speed.toFixed(2)} speed` : ''
  holdEl.textContent = `${mine?.tiles ?? 0} tiles · ${formatPct(mine?.avgCulture ?? 0)} culture${speedNote}`
  const remain = Math.max(0, CULTURE_TICK_INTERVAL_MS - state.cultureAcc)
  const secs = Math.ceil(remain / 1000)
  clockEl.textContent = `Culture +${CULTURE_INCREMENT_PCT}% in ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`
  const want = lastMove && held.has(lastMove) ? MOVE[lastMove] : null
  if (!human.alive) headingEl.textContent = 'Respawning'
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

  if (!human.alive) {
    const remainSec = Math.max(0, (human.respawnAt - state.time) / 1000)
    deathEl.replaceChildren()
    const title = document.createElement('div')
    title.textContent = human.lastDeath || 'Eliminated'
    const sub = document.createElement('span')
    sub.textContent = `Respawn in ${remainSec.toFixed(1)}s`
    deathEl.append(title, sub)
    deathEl.style.display = 'block'
  } else {
    deathEl.style.display = 'none'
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
  const open = selected !== null
  menuEl.classList.toggle('open', open)
  menuEl.setAttribute('aria-hidden', open ? 'false' : 'true')
  document.body.classList.toggle('building', open)
  if (!selected) return
  const cell = getCell(state, selected.x, selected.y)
  const culture = cell.cultures.you ?? 0
  menuTitle.textContent = `${selected.x}, ${selected.y}`
  menuCulture.replaceChildren()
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

  const neighbors = ownedNeighbors(selected.x, selected.y)
  if (cell.building) {
    const current = previewEffect(cell.building, culture)
    menuExisting.textContent = `${buildingDef(cell.building).name} is built. ${current.scaledLabel}. ${neighbors} adjacent tiles you own. Replacing costs full price.`
  } else {
    menuExisting.textContent = `Empty. Your culture here is ${formatPct(culture)}. ${neighbors} adjacent tiles you own.`
  }

  for (const button of menuGrid.querySelectorAll<HTMLButtonElement>('button')) {
    const id = button.dataset.build as BuildingId
    button.classList.toggle('poor', state.players[0].money < buildingCost(id))
    button.classList.toggle('on', id === detailId)
  }

  const def = buildingDef(detailId)
  const preview = previewEffect(detailId, culture)
  const nowGold = tileGold(selected.x, selected.y, cell.building)
  const nextGold = tileGold(selected.x, selected.y, detailId)
  menuDetail.replaceChildren()
  const title = document.createElement('p')
  const name = document.createElement('strong')
  name.textContent = `${def.name} · ${buildingCost(detailId)} gold`
  title.append(name)
  const blurb = document.createElement('p')
  blurb.textContent = def.blurb
  const base = document.createElement('p')
  base.textContent = preview.baseLabel
  const scaled = document.createElement('p')
  scaled.textContent = preview.scaledLabel
  const money = document.createElement('p')
  if (cell.building && cell.building !== detailId) {
    money.textContent = `Replacing ${buildingDef(cell.building).name} changes this tile from ${nowGold.toFixed(2)}/s to ${nextGold.toFixed(2)}/s.`
  } else if (cell.building === detailId) {
    money.textContent = `${def.name} is already here. This tile earns ${nowGold.toFixed(2)}/s.`
  } else {
    money.textContent = `This tile earns ${nowGold.toFixed(2)}/s. With ${def.name}: ${nextGold.toFixed(2)}/s.`
  }
  menuDetail.append(title, blurb, base, scaled, money)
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
  button.addEventListener('click', () => build(building.id))
  menuGrid.append(button)
}

must<HTMLButtonElement>('#menu-close').addEventListener('click', () => {
  selected = null
})

canvas.addEventListener('click', (event) => {
  ensureAudio()
  const cell = pick(event.clientX, event.clientY)
  const human = state.players[0]
  if (!cell || !human.alive || getCell(state, cell.x, cell.y).owner !== 'you') {
    selected = null
    return
  }
  selected = cell
  detailId = getCell(state, cell.x, cell.y).building ?? detailId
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
    selected = null
    return
  }
  if (event.code === 'KeyP') {
    paused = !paused
    document.body.classList.toggle('paused', paused)
    showToast(paused ? 'Paused' : 'Resumed', 1200)
    return
  }
  const building = buildingForHotkey(event.code)
  if (building) build(building)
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
showToast('WASD or arrows. Loop back onto your land to capture. Click a tile you own to build.', 6500)
let last = performance.now()
requestAnimationFrame(frame)
