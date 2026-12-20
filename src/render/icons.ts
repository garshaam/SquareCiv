import type { BuildingId } from '../game/buildings'

/** 24×24 stroke icons, shared by the build menu. */
export function iconSvg(id: BuildingId): string {
  const body: Record<BuildingId, string> = {
    mint: '<path d="M12 3.5 19 12 12 20.5 5 12Z"/><path d="M12 8v8"/>',
    'trading-post': '<path d="M12 20.5V8M8 8h8M12 8 7 4.5M12 8l5-3.5"/>',
    fortress: '<path d="M5 20.5V10.5h3V8h2.2v2.5h3.6V8H16V10.5h3v10"/>',
    base: '<path d="M4.5 11.5 12 5.5l7.5 6M7 11.2V19h10v-7.8M10.5 19v-4h3v4"/>',
    camp: '<path d="M6 16.5 12 7l6 9.5M8.5 13.5h7"/>',
    beacon:
      '<path d="M10 20.5V11l2-6 2 6v9.5"/><path d="M7 8.5c1.2-1 2.6-1.2 5-1.2M17 8.5c-1.2-1-2.6-1.2-5-1.2"/>',
  }
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${body[id]}</svg>`
}

/** Draw the same icon centered at (x, y), about `size` pixels across. */
export function drawIcon(
  ctx: CanvasRenderingContext2D,
  id: BuildingId,
  x: number,
  y: number,
  size: number,
): void {
  ctx.save()
  ctx.translate(x, y)
  const scale = size / 24
  ctx.scale(scale, scale)
  ctx.translate(-12, -12)
  ctx.lineWidth = 1.8
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = '#f6f0e4'
  ctx.fillStyle = 'rgba(8, 10, 14, 0.45)'
  ctx.fillRect(2, 2, 20, 20)
  ctx.strokeStyle = '#f6f0e4'
  traceIcon(ctx, id)
  ctx.restore()
}

function traceIcon(ctx: CanvasRenderingContext2D, id: BuildingId): void {
  switch (id) {
    case 'mint':
      ctx.beginPath()
      ctx.moveTo(12, 4)
      ctx.lineTo(19, 12)
      ctx.lineTo(12, 20)
      ctx.lineTo(5, 12)
      ctx.closePath()
      ctx.stroke()
      break
    case 'trading-post':
      ctx.beginPath()
      ctx.moveTo(12, 20)
      ctx.lineTo(12, 8)
      ctx.moveTo(7, 8)
      ctx.lineTo(17, 8)
      ctx.moveTo(12, 8)
      ctx.lineTo(7.5, 4.5)
      ctx.moveTo(12, 8)
      ctx.lineTo(16.5, 4.5)
      ctx.stroke()
      break
    case 'base':
      ctx.beginPath()
      ctx.moveTo(4.5, 11.5)
      ctx.lineTo(12, 5.5)
      ctx.lineTo(19.5, 11.5)
      ctx.moveTo(7, 11.2)
      ctx.lineTo(7, 19)
      ctx.lineTo(17, 19)
      ctx.lineTo(17, 11.2)
      ctx.moveTo(10.5, 19)
      ctx.lineTo(10.5, 15)
      ctx.lineTo(13.5, 15)
      ctx.lineTo(13.5, 19)
      ctx.stroke()
      break
    case 'camp':
      ctx.beginPath()
      ctx.moveTo(6, 17)
      ctx.lineTo(12, 7)
      ctx.lineTo(18, 17)
      ctx.moveTo(8.5, 13.5)
      ctx.lineTo(15.5, 13.5)
      ctx.stroke()
      break
    case 'fortress':
      ctx.beginPath()
      ctx.rect(5.5, 10, 13, 10)
      ctx.moveTo(5.5, 10)
      ctx.lineTo(5.5, 7.5)
      ctx.lineTo(8.2, 7.5)
      ctx.lineTo(8.2, 10)
      ctx.moveTo(10.4, 10)
      ctx.lineTo(10.4, 7.5)
      ctx.lineTo(13.6, 7.5)
      ctx.lineTo(13.6, 10)
      ctx.moveTo(15.8, 10)
      ctx.lineTo(15.8, 7.5)
      ctx.lineTo(18.5, 7.5)
      ctx.lineTo(18.5, 10)
      ctx.stroke()
      break
    case 'beacon':
      ctx.beginPath()
      ctx.moveTo(10.2, 20)
      ctx.lineTo(10.2, 12)
      ctx.lineTo(12, 6)
      ctx.lineTo(13.8, 12)
      ctx.lineTo(13.8, 20)
      ctx.moveTo(6.5, 9)
      ctx.quadraticCurveTo(9, 7, 12, 7.4)
      ctx.moveTo(17.5, 9)
      ctx.quadraticCurveTo(15, 7, 12, 7.4)
      ctx.stroke()
      break
  }
}
