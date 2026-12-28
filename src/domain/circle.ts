import type { Item } from './items'
/** The day circle: midnight at the top, going clockwise. */
export const SNAP = 15
export const point = (min: number, r: number, c = 180): [number, number] => {
  const a = (min / 1440) * 2 * Math.PI
  return [c + r * Math.sin(a), c - r * Math.cos(a)]
}
export const minuteAt = (dx: number, dy: number) => ((Math.atan2(dx, -dy) / (2 * Math.PI)) * 1440 + 1440) % 1440
export const snap = (min: number) => Math.round(min / SNAP) * SNAP
export function arc(from: number, to: number, r: number) {
  const len = Math.min(to - from, 1439), [x1, y1] = point(from, r), [x2, y2] = point(from + len, r)
  return `M${x1.toFixed(2)} ${y1.toFixed(2)}A${r} ${r} 0 ${len > 720 ? 1 : 0} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`
}
/** The shortest way round between two times, so dragging past midnight does not jump. */
export const turn = (from: number, to: number) => ((to - from + 2160) % 1440) - 720

export type DragMode = 'move' | 'start' | 'end'
/** New times after dragging by `delta` minutes. A slice stays inside its day and is at least 15 minutes long. */
export function dragged(start: number, end: number, delta: number, mode: DragMode): [number, number] {
  if (mode === 'move') { const len = end - start, s = Math.min(1440 - len, Math.max(0, snap(start + delta))); return [s, s + len] }
  if (mode === 'start') return [Math.max(0, Math.min(end - SNAP, snap(start + delta))), end]
  return [start, Math.min(1440, Math.max(start + SNAP, snap(end + delta)))]
}
/** Things at the same time share the width of the ring. */
export function lanes(items: Item[]): Map<string, { lane: number; of: number }> {
  const out = new Map<string, { lane: number; of: number }>()
  let group: Item[] = [], until = -1
  const close = () => {
    const ends: number[] = [], at = group.map((i) => { let l = ends.findIndex((e) => e <= i.start!); if (l < 0) l = ends.length; ends[l] = i.end!; return l })
    group.forEach((i, n) => out.set(i.id, { lane: at[n]!, of: ends.length })); group = []
  }
  for (const i of items.filter((x) => x.start !== null && x.end !== null).sort((a, b) => a.start! - b.start! || b.end! - a.end!)) {
    if (group.length && i.start! >= until) { close(); until = -1 }
    group.push(i); until = Math.max(until, i.end!)
  }
  if (group.length) close()
  return out
}
