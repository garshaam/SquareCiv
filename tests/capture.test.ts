import { describe, expect, it } from 'vitest'
import { captureTrail } from '../src/game/capture'

function empty(cols: number, rows: number): (string | null)[][] {
  return Array.from({ length: rows }, () => Array.from({ length: cols }, () => null))
}

function show(owners: (string | null)[][]): string {
  return owners.map((row) => row.map((cell) => cell ?? '.').join('')).join('\n')
}

describe('captureTrail', () => {
  it('claims an open trail without flooding neighboring empty land', () => {
    const owners = empty(8, 6)
    owners[2][1] = 'A'
    const captured = captureTrail(owners, 'A', [
      { x: 2, y: 2 },
      { x: 3, y: 2 },
      { x: 4, y: 2 },
    ])

    expect(captured).toEqual([
      { x: 2, y: 2 },
      { x: 3, y: 2 },
      { x: 4, y: 2 },
    ])
    expect(owners[2][1]).toBe('A')
    expect(owners[1][3]).toBeNull()
    expect(owners[3][3]).toBeNull()
    expect(show(owners)).toBe(
      [
        '........',
        '........',
        '.AAAA...',
        '........',
        '........',
        '........',
      ].join('\n'),
    )
  })

  it('flood-fills the interior of a closed trail and leaves the outside alone', () => {
    const owners = empty(9, 7)
    for (let y = 2; y <= 5; y++) owners[y][2] = 'A'

    const trail = [
      { x: 3, y: 2 },
      { x: 4, y: 2 },
      { x: 5, y: 2 },
      { x: 6, y: 2 },
      { x: 6, y: 3 },
      { x: 6, y: 4 },
      { x: 6, y: 5 },
      { x: 5, y: 5 },
      { x: 4, y: 5 },
      { x: 3, y: 5 },
    ]
    const captured = captureTrail(owners, 'A', trail)
    const keys = captured.map((p) => `${p.x},${p.y}`).sort()

    expect(keys).toEqual(
      [
        '3,2',
        '3,3',
        '3,4',
        '3,5',
        '4,2',
        '4,3',
        '4,4',
        '4,5',
        '5,2',
        '5,3',
        '5,4',
        '5,5',
        '6,2',
        '6,3',
        '6,4',
        '6,5',
      ].sort(),
    )
    expect(show(owners)).toBe(
      [
        '.........',
        '.........',
        '..AAAAA..',
        '..AAAAA..',
        '..AAAAA..',
        '..AAAAA..',
        '.........',
      ].join('\n'),
    )
  })

  it('converts enemy land inside the loop and keeps enemy land outside it', () => {
    const owners = empty(9, 7)
    for (let y = 2; y <= 5; y++) owners[y][2] = 'A'
    owners[3][4] = 'B'
    owners[4][4] = 'B'
    owners[6][8] = 'B'
    owners[0][0] = 'B'

    captureTrail(owners, 'A', [
      { x: 3, y: 2 },
      { x: 4, y: 2 },
      { x: 5, y: 2 },
      { x: 6, y: 2 },
      { x: 6, y: 3 },
      { x: 6, y: 4 },
      { x: 6, y: 5 },
      { x: 5, y: 5 },
      { x: 4, y: 5 },
      { x: 3, y: 5 },
    ])

    expect(owners[3][4]).toBe('A')
    expect(owners[4][4]).toBe('A')
    expect(owners[6][8]).toBe('B')
    expect(owners[0][0]).toBe('B')
    expect(owners[3][1]).toBeNull()
  })

  it('does not list cells the player already owned', () => {
    const owners = empty(6, 5)
    owners[2][2] = 'A'
    const captured = captureTrail(owners, 'A', [
      { x: 3, y: 2 },
      { x: 3, y: 1 },
      { x: 2, y: 1 },
      { x: 1, y: 1 },
      { x: 1, y: 2 },
      { x: 1, y: 3 },
      { x: 2, y: 3 },
      { x: 3, y: 3 },
    ])
    expect(captured.some((p) => p.x === 2 && p.y === 2)).toBe(false)
    expect(owners[2][2]).toBe('A')
    // The ring around (2,2) has no empty interior; only the trail is new.
    expect(captured).toHaveLength(8)
    expect(owners[0][0]).toBeNull()
  })

  it('fills every hole when territory already seals the map edge off', () => {
    const owners = empty(5, 5)
    for (let x = 0; x < 5; x++) {
      owners[0][x] = 'A'
      owners[4][x] = 'A'
    }
    for (let y = 0; y < 5; y++) {
      owners[y][0] = 'A'
      owners[y][4] = 'A'
    }
    owners[2][2] = 'B'
    const captured = captureTrail(owners, 'A', [])
    expect(owners[2][2]).toBe('A')
    expect(owners[1][1]).toBe('A')
    expect(captured.map((p) => `${p.x},${p.y}`).sort()).toEqual(
      ['1,1', '1,2', '1,3', '2,1', '2,2', '2,3', '3,1', '3,2', '3,3'].sort(),
    )
  })
})
