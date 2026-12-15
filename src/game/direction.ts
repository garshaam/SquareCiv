export const Dir = {
  Up: 0,
  Right: 1,
  Down: 2,
  Left: 3,
} as const

export type Dir = (typeof Dir)[keyof typeof Dir]

export const DIR_DELTA: readonly { readonly x: number; readonly y: number }[] = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
]

export const DIR_GLYPH = ['↑', '→', '↓', '←'] as const

export function opposite(dir: Dir): Dir {
  return ((dir + 2) % 4) as Dir
}

export function rotate(dir: Dir, turn: 1 | -1): Dir {
  return ((dir + turn + 4) % 4) as Dir
}

/** Apply a queued turn when the head reaches a grid point. Opposite input is ignored. */
export function resolveTurn(current: Dir, queued: Dir | null): Dir {
  if (queued === null || queued === opposite(current)) return current
  return queued
}

export function headPoint(player: {
  x: number
  y: number
  dir: Dir
  progress: number
  alive: boolean
}): { x: number; y: number } {
  if (!player.alive) return { x: player.x, y: player.y }
  const delta = DIR_DELTA[player.dir]
  return {
    x: player.x + delta.x * player.progress,
    y: player.y + delta.y * player.progress,
  }
}
