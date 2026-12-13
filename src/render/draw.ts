import type { CultureMap } from '../game/culture'
import { DIR_DELTA, headPoint } from '../game/direction'
import type { GameState, Player } from '../game/types'
import { drawIcon } from './icons'

export interface Camera {
  x: number
  y: number
  cellSize: number
  width: number
  height: number
  selected: { x: number; y: number } | null
  shakeX: number
  shakeY: number
}

const VOID: [number, number, number] = [16, 21, 30]
const PAPER: [number, number, number] = [12, 15, 22]

function hexToRgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function mix(a: [number, number, number], b: [number, number, number], t: number): string {
  const u = Math.max(0, Math.min(1, t))
  const r = Math.round(a[0] + (b[0] - a[0]) * u)
  const g = Math.round(a[1] + (b[1] - a[1]) * u)
  const bl = Math.round(a[2] + (b[2] - a[2]) * u)
  return `rgb(${r} ${g} ${bl})`
}

function dominant(cultures: CultureMap): { id: string; pct: number } | null {
  let best: { id: string; pct: number } | null = null
  for (const [id, pct] of Object.entries(cultures)) {
    if (pct > (best?.pct ?? 0)) best = { id, pct }
  }
  return best
}

export function drawGame(ctx: CanvasRenderingContext2D, state: GameState, camera: Camera): void {
  const { width, height, cellSize } = camera
  const camX = camera.x + camera.shakeX / cellSize
  const camY = camera.y + camera.shakeY / cellSize
  const gap = Math.max(1, Math.round(cellSize * 0.075))
  const colors = new Map(state.players.map((player) => [player.id, hexToRgb(player.color)]))

  const sx = (x: number) => width / 2 + (x - camX) * cellSize
  const sy = (y: number) => height / 2 + (y - camY) * cellSize

  ctx.fillStyle = mix(PAPER, PAPER, 1)
  ctx.fillRect(0, 0, width, height)

  const x0 = Math.max(0, Math.floor(camX - width / cellSize / 2) - 1)
  const x1 = Math.min(state.cols - 1, Math.ceil(camX + width / cellSize / 2) + 1)
  const y0 = Math.max(0, Math.floor(camY - height / cellSize / 2) - 1)
  const y1 = Math.min(state.rows - 1, Math.ceil(camY + height / cellSize / 2) + 1)
  const pulse = state.pulse

  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const cell = state.cells[y * state.cols + x]
      const px = sx(x) + gap / 2
      const py = sy(y) + gap / 2
      const outer = cellSize - gap
      const lead = cell.owner ? { id: cell.owner, pct: cell.cultures[cell.owner] ?? 0 } : dominant(cell.cultures)
      if (!lead) {
        ctx.fillStyle = mix(PAPER, VOID, 0.55)
        ctx.fillRect(px, py, outer, outer)
        continue
      }
      const rgb = colors.get(lead.id) ?? [180, 180, 180]
      const pct = Math.max(0, Math.min(100, lead.pct))
      if (!cell.owner) {
        ctx.fillStyle = mix(VOID, rgb, 0.1 + 0.2 * (pct / 100))
        ctx.fillRect(px, py, outer, outer)
        continue
      }
      ctx.fillStyle = mix(VOID, rgb, 0.36 + 0.34 * (pct / 100) + pulse * 0.06)
      ctx.fillRect(px, py, outer, outer)
      const grow = 0.3 + 0.7 * (pct / 100)
      const inner = outer * grow
      const inset = (outer - inner) / 2
      ctx.fillStyle = mix(VOID, rgb, 0.48 + 0.52 * (pct / 100) + pulse * 0.08)
      ctx.fillRect(px + inset, py + inset, inner, inner)
      ctx.strokeStyle = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${0.28 + 0.7 * (pct / 100)})`
      ctx.lineWidth = 1
      ctx.strokeRect(px + 0.5, py + 0.5, outer - 1, outer - 1)
    }
  }

  ctx.strokeStyle = 'rgba(214, 84, 70, 0.9)'
  ctx.lineWidth = Math.max(2, cellSize * 0.08)
  ctx.strokeRect(sx(0), sy(0), state.cols * cellSize, state.rows * cellSize)

  for (const player of state.players) {
    const rgb = colors.get(player.id)
    if (!rgb) continue
    for (const point of player.trail) {
      if (point.x < x0 || point.x > x1 || point.y < y0 || point.y > y1) continue
      const outer = cellSize - gap
      const px = sx(point.x) + gap / 2
      const py = sy(point.y) + gap / 2
      const inset = outer * 0.22
      ctx.fillStyle = mix([255, 248, 236], rgb, 0.28)
      ctx.fillRect(px + inset, py + inset, outer - inset * 2, outer - inset * 2)
    }
    if (player.trail.length > 0 && player.alive) {
      const head = headPoint(player)
      ctx.beginPath()
      const first = player.trail[0]
      ctx.moveTo(sx(first.x + 0.5), sy(first.y + 0.5))
      for (let i = 1; i < player.trail.length; i++) {
        ctx.lineTo(sx(player.trail[i].x + 0.5), sy(player.trail[i].y + 0.5))
      }
      ctx.lineTo(sx(player.x + 0.5), sy(player.y + 0.5))
      ctx.lineTo(sx(head.x + 0.5), sy(head.y + 0.5))
      ctx.strokeStyle = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.95)`
      ctx.lineWidth = Math.max(2, cellSize * 0.11)
      ctx.lineJoin = 'round'
      ctx.lineCap = 'round'
      ctx.stroke()
    }
  }

  if (cellSize >= 16) {
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const building = state.cells[y * state.cols + x].building
        if (!building) continue
        drawIcon(ctx, building, sx(x + 0.5), sy(y + 0.5), cellSize * 0.46)
      }
    }
  }

  const selected = camera.selected
  if (selected && selected.x >= 0 && selected.y >= 0 && selected.x < state.cols && selected.y < state.rows) {
    const pad = gap / 2
    ctx.strokeStyle = '#f4efe4'
    ctx.lineWidth = 2
    ctx.strokeRect(sx(selected.x) + pad, sy(selected.y) + pad, cellSize - gap, cellSize - gap)
  }

  const drawHead = (player: Player) => {
    if (!player.alive) return
    const rgb = colors.get(player.id)
    if (!rgb) return
    const head = headPoint(player)
    const x = sx(head.x + 0.5)
    const y = sy(head.y + 0.5)
    if (x < -40 || y < -40 || x > width + 40 || y > height + 40) return
    const s = cellSize * 0.29
    ctx.fillStyle = mix([255, 250, 240], rgb, 0.22)
    ctx.fillRect(x - s, y - s, s * 2, s * 2)
    ctx.lineWidth = player.id === state.humanId ? 2.5 : 1.5
    ctx.strokeStyle = player.id === state.humanId ? '#fffaf0' : `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.9)`
    ctx.strokeRect(x - s, y - s, s * 2, s * 2)
    const delta = DIR_DELTA[player.dir]
    ctx.beginPath()
    ctx.arc(x + delta.x * s * 0.95, y + delta.y * s * 0.95, Math.max(2.5, s * 0.32), 0, Math.PI * 2)
    ctx.fillStyle = '#fffaf0'
    ctx.fill()
    if (cellSize >= 18) {
      ctx.font = `600 ${Math.max(10, cellSize * 0.28)}px Outfit, sans-serif`
      ctx.textAlign = 'center'
      ctx.fillStyle = 'rgba(8, 10, 14, 0.72)'
      ctx.fillText(player.name, x + 1, y - s - 5)
      ctx.fillStyle = '#f6f1e6'
      ctx.fillText(player.name, x, y - s - 6)
    }
  }

  for (const player of state.players) {
    if (player.id !== state.humanId) drawHead(player)
  }
  const human = state.players.find((player) => player.id === state.humanId)
  if (human) drawHead(human)
}

export function drawMinimap(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  camera: Pick<Camera, 'x' | 'y' | 'width' | 'height' | 'cellSize'>,
): void {
  const w = ctx.canvas.width
  const h = ctx.canvas.height
  ctx.fillStyle = '#10151e'
  ctx.fillRect(0, 0, w, h)
  const sx = w / state.cols
  const sy = h / state.rows
  const colors = new Map(state.players.map((player) => [player.id, player.color]))
  for (let y = 0; y < state.rows; y++) {
    for (let x = 0; x < state.cols; x++) {
      const cell = state.cells[y * state.cols + x]
      const id = cell.owner ?? cell.trail
      if (!id) continue
      ctx.fillStyle = colors.get(id) ?? '#888'
      ctx.globalAlpha = cell.owner ? 0.35 + 0.65 * ((cell.cultures[cell.owner] ?? 0) / 100) : 1
      ctx.fillRect(x * sx, y * sy, Math.ceil(sx), Math.ceil(sy))
    }
  }
  ctx.globalAlpha = 1
  for (const player of state.players) {
    if (!player.alive) continue
    ctx.fillStyle = player.id === state.humanId ? '#fffaf0' : player.color
    const head = headPoint(player)
    ctx.fillRect(head.x * sx, head.y * sy, Math.max(2, sx * 1.6), Math.max(2, sy * 1.6))
  }
  const viewW = camera.width / camera.cellSize
  const viewH = camera.height / camera.cellSize
  ctx.strokeStyle = 'rgba(244, 239, 228, 0.85)'
  ctx.lineWidth = 1
  ctx.strokeRect((camera.x - viewW / 2) * sx, (camera.y - viewH / 2) * sy, viewW * sx, viewH * sy)
}
