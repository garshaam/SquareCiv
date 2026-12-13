import type { BuildingId } from '../game/buildings'

/** 24×24 stroke icons, shared by the build menu. */
export function iconSvg(id: BuildingId): string {
  const body: Record<BuildingId, string> = {
    market:
      '<circle cx="12" cy="12" r="6.5"/><path d="M12 8.5v7M9.5 10.5h4.2a1.6 1.6 0 0 1 0 3.2H10"/>',
    mint: '<path d="M12 3.5 19 12 12 20.5 5 12Z"/><path d="M12 8v8"/>',
    guild: '<circle cx="7" cy="12" r="2.2"/><circle cx="17" cy="8" r="2.2"/><circle cx="17" cy="16" r="2.2"/><path d="M9 11.2 15 8.8M9 12.8 15 15.2"/>',
    shrine: '<path d="M12 3.5c2 3 4.5 5 4.5 8.2a4.5 4.5 0 0 1-9 0C7.5 8.5 10 6.5 12 3.5Z"/>',
    academy: '<path d="M4.5 8.5 12 5l7.5 3.5L12 12Z"/><path d="M7 10.2v4.2c1.6 1.3 3.2 1.8 5 1.8s3.4-.5 5-1.8v-4.2"/>',
    monument: '<path d="M12 3.5 16.5 18H7.5Z"/><path d="M6 20.5h12"/>',
    fortress: '<path d="M5 20.5V10.5h3V8h2.2v2.5h3.6V8H16V10.5h3v10"/>',
    beacon: '<path d="M10 20.5V11l2-6 2 6v9.5"/><path d="M7 8.5c1.2-1 2.6-1.2 5-1.2M17 8.5c-1.2-1-2.6-1.2-5-1.2M6 5.5c1.6-1.2 3.6-1.6 6-1.6M18 5.5c-1.6-1.2-3.6-1.6-6-1.6"/>',
    barracks: '<path d="M7 6.5 17 17.5M17 6.5 7 17.5"/><path d="M8.5 6.5H6v2.5M15.5 17.5H18V15"/>',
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
    case 'market':
      ctx.beginPath()
      ctx.arc(12, 12, 6.2, 0, Math.PI * 2)
      ctx.moveTo(12, 9)
      ctx.lineTo(12, 15)
      ctx.moveTo(9.6, 10.6)
      ctx.lineTo(13.4, 10.6)
      ctx.stroke()
      break
    case 'mint':
      ctx.beginPath()
      ctx.moveTo(12, 4)
      ctx.lineTo(19, 12)
      ctx.lineTo(12, 20)
      ctx.lineTo(5, 12)
      ctx.closePath()
      ctx.stroke()
      break
    case 'guild':
      for (const [cx, cy] of [
        [7, 12],
        [16.5, 8],
        [16.5, 16],
      ] as const) {
        ctx.beginPath()
        ctx.arc(cx, cy, 2.1, 0, Math.PI * 2)
        ctx.stroke()
      }
      ctx.beginPath()
      ctx.moveTo(9, 11)
      ctx.lineTo(14.5, 8.6)
      ctx.moveTo(9, 13)
      ctx.lineTo(14.5, 15.4)
      ctx.stroke()
      break
    case 'shrine':
      ctx.beginPath()
      ctx.moveTo(12, 4)
      ctx.bezierCurveTo(16, 8, 16.5, 11, 16.5, 13.2)
      ctx.arc(12, 13.4, 4.5, 0.2, Math.PI - 0.2, false)
      ctx.bezierCurveTo(7.5, 11, 8, 8, 12, 4)
      ctx.stroke()
      break
    case 'academy':
      ctx.beginPath()
      ctx.moveTo(4.5, 9)
      ctx.lineTo(12, 5.5)
      ctx.lineTo(19.5, 9)
      ctx.lineTo(12, 12.5)
      ctx.closePath()
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(7.2, 11)
      ctx.lineTo(7.2, 15)
      ctx.moveTo(16.8, 11)
      ctx.lineTo(16.8, 15)
      ctx.moveTo(7.2, 15)
      ctx.quadraticCurveTo(12, 18, 16.8, 15)
      ctx.stroke()
      break
    case 'monument':
      ctx.beginPath()
      ctx.moveTo(12, 3.5)
      ctx.lineTo(16.5, 17.5)
      ctx.lineTo(7.5, 17.5)
      ctx.closePath()
      ctx.moveTo(6, 20)
      ctx.lineTo(18, 20)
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
    case 'barracks':
      ctx.beginPath()
      ctx.moveTo(7, 7)
      ctx.lineTo(17, 17)
      ctx.moveTo(17, 7)
      ctx.lineTo(7, 17)
      ctx.stroke()
      break
  }
}
