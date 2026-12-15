export interface GridPoint {
  x: number
  y: number
}

/**
 * Splix-style closure.
 *
 * Trail cells are claimed first, which seals them as walls. Empty and enemy
 * cells that cannot be reached from the map border by a 4-connected walk
 * through non-owned cells are enclosed and claimed too. Cells the player
 * already owns are left untouched.
 *
 * `owners` is mutated. The returned points are newly claimed cells, trail first.
 */
export function captureTrail(
  owners: (string | null)[][],
  playerId: string,
  trail: readonly GridPoint[],
): GridPoint[] {
  const rows = owners.length
  if (rows === 0) return []
  const cols = owners[0].length
  const captured: GridPoint[] = []

  const claim = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= cols || y >= rows) return
    if (owners[y][x] === playerId) return
    owners[y][x] = playerId
    captured.push({ x, y })
  }

  for (const point of trail) claim(point.x, point.y)

  const seen = new Uint8Array(cols * rows)
  const qx: number[] = []
  const qy: number[] = []
  let head = 0

  const seed = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= cols || y >= rows) return
    if (owners[y][x] === playerId) return
    const index = y * cols + x
    if (seen[index]) return
    seen[index] = 1
    qx.push(x)
    qy.push(y)
  }

  for (let x = 0; x < cols; x++) {
    seed(x, 0)
    seed(x, rows - 1)
  }
  for (let y = 0; y < rows; y++) {
    seed(0, y)
    seed(cols - 1, y)
  }

  while (head < qx.length) {
    const x = qx[head]
    const y = qy[head]
    head++
    seed(x + 1, y)
    seed(x - 1, y)
    seed(x, y + 1)
    seed(x, y - 1)
  }

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (owners[y][x] !== playerId && !seen[y * cols + x]) claim(x, y)
    }
  }

  return captured
}
