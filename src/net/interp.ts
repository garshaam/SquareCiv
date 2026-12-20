import { headPoint, type Dir } from '../game/direction'

export interface Pose {
  id: string
  x: number
  y: number
  dir: number
  progress: number
  alive: boolean
}

export interface PoseFrame {
  time: number
  players: readonly Pose[]
}

function asDir(dir: number): Dir {
  if (dir === 0 || dir === 1 || dir === 2 || dir === 3) return dir
  return 1
}

function headOf(pose: Pose): { x: number; y: number; dir: number } {
  if (!pose.alive) return { x: pose.x, y: pose.y, dir: pose.dir }
  const head = headPoint({
    x: pose.x,
    y: pose.y,
    dir: asDir(pose.dir),
    progress: pose.progress,
    alive: true,
  })
  return { x: head.x, y: head.y, dir: pose.dir }
}

/** Blend two recorded heads. A death or respawn snaps instead of sliding across the map. */
export function blendPoses(from: Pose, to: Pose, alpha: number): { x: number; y: number; dir: number } {
  if (from.alive !== to.alive || !to.alive) return headOf(to)
  const a = headOf(from)
  const b = headOf(to)
  const t = Math.max(0, Math.min(1, alpha))
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    dir: t < 0.5 ? from.dir : to.dir,
  }
}

export function poseAt(
  frames: readonly PoseFrame[],
  time: number,
  id: string,
): { x: number; y: number; dir: number } | null {
  if (frames.length === 0) return null
  const find = (frame: PoseFrame) => frame.players.find((player) => player.id === id)
  if (frames.length === 1 || time <= frames[0].time) {
    const pose = find(frames[0])
    return pose ? headOf(pose) : null
  }
  const last = frames.length - 1
  if (time >= frames[last].time) {
    const pose = find(frames[last])
    return pose ? headOf(pose) : null
  }
  let index = 0
  while (index < last - 1 && frames[index + 1].time <= time) index++
  const from = find(frames[index])
  const to = find(frames[index + 1])
  if (!from || !to) {
    const pose = to ?? from
    return pose ? headOf(pose) : null
  }
  const span = frames[index + 1].time - frames[index].time
  const alpha = span <= 0 ? 1 : (time - frames[index].time) / span
  return blendPoses(from, to, alpha)
}
