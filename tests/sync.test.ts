import { describe, expect, it } from 'vitest'
import { Dir } from '../src/game/direction'
import { AuthoritativeMatch } from '../src/net/match'
import { blendPoses, poseAt } from '../src/net/interp'
import { applyNetSnap } from '../src/net/snapshot'

const seats = [
  { id: 'a', name: 'Ada', color: '#ffd56a', bot: false },
  { id: 'b', name: 'Bea', color: '#7eb6ff', bot: false },
]

describe('server state sync', () => {
  it('copies an authoritative snapshot onto a second view, including a later input', () => {
    const match = new AuthoritativeMatch({ seats, seed: 4, cols: 40, rows: 30 })
    expect(match.state.players.every((player) => player.alive)).toBe(true)
    expect(match.state.cells.some((cell) => cell.owner === 'a' && cell.cultures.a === 20)).toBe(true)

    const full = match.snapshot(true)
    expect(full.kind).toBe('full')
    let applied = applyNetSnap(null, full, -1, 'a')
    expect(applied.applied).toBe(true)
    expect(applied.state.humanId).toBe('a')
    expect(applied.state.players.map((player) => [player.id, player.x, player.y])).toEqual(
      match.state.players.map((player) => [player.id, player.x, player.y]),
    )

    match.direction('a', Dir.Right)
    match.step(50)
    const delta = match.snapshot(false)
    expect(delta.kind).toBe('delta')
    expect(delta.base).toBe(full.seq)
    const serverA = match.state.players.find((player) => player.id === 'a')
    expect(serverA?.queued).toBe(Dir.Right)

    applied = applyNetSnap(applied.state, delta, applied.lastSeq, 'a')
    expect(applied.applied).toBe(true)
    const viewA = applied.state.players.find((player) => player.id === 'a')
    expect(viewA?.x).toBe(serverA?.x)
    expect(viewA?.y).toBe(serverA?.y)
    expect(viewA?.queued).toBe(Dir.Right)
    expect(viewA?.dir).toBe(serverA?.dir)

    const gap = applyNetSnap(applied.state, { ...delta, seq: delta.seq + 5, base: delta.seq + 4 }, applied.lastSeq, 'a')
    expect(gap.applied).toBe(false)
    expect(gap.lastSeq).toBe(applied.lastSeq)
  })

  it('removes a disconnected player and ends the match when one human remains', () => {
    const match = new AuthoritativeMatch({ seats, seed: 9, cols: 40, rows: 30 })
    match.abandon('b')
    const gone = match.state.players.find((player) => player.id === 'b')
    expect(gone?.alive).toBe(false)
    expect(gone?.departed).toBe(true)
    expect(match.state.cells.some((cell) => cell.owner === 'b' || cell.trail === 'b')).toBe(false)

    match.step(50)
    expect(match.state.winnerId).toBe('a')
    expect(match.state.players.find((player) => player.id === 'b')?.alive).toBe(false)

    match.step(5_000)
    expect(match.state.players.find((player) => player.id === 'b')?.alive).toBe(false)
  })
})

describe('interpolation', () => {
  it('blends head positions between two snapshots', () => {
    const from = { id: 'a', x: 0, y: 2, dir: Dir.Right, progress: 0, alive: true }
    const to = { id: 'a', x: 2, y: 2, dir: Dir.Right, progress: 0, alive: true }
    expect(blendPoses(from, to, 0.5).x).toBeCloseTo(1)
    expect(blendPoses(from, to, 0.5).y).toBeCloseTo(2)

    const frames = [
      { time: 0, players: [from] },
      { time: 100, players: [to] },
    ]
    expect(poseAt(frames, 50, 'a')?.x).toBeCloseTo(1)
    expect(poseAt(frames, 0, 'a')?.x).toBeCloseTo(0)
    expect(poseAt(frames, 100, 'a')?.x).toBeCloseTo(2)

    const dead = { ...to, alive: false, x: 9, y: 9 }
    expect(blendPoses(from, dead, 0.5)).toEqual({ x: 9, y: 9, dir: Dir.Right })
  })
})
