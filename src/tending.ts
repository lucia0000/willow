import { stamp, update } from './actions'
import type { WillowDb } from './db'
import { nextRepeat, type Item } from './domain/items'
import { FIRST, markId, POINTS, type Fresh, type Habit, type Mark, type Routine, type Tend } from './domain/tend'

/** Puts the first habits and routines in, once. Deleted ones leave a mark, so they do not come back. */
export const seed = (d: WillowDb) => d.transaction('rw', d.tend, async () => {
  const there = new Set(await d.tend.toCollection().primaryKeys())
  await d.tend.bulkAdd(FIRST.filter((t) => !there.has(t.id)))
})
export const saveTend = (d: WillowDb, t: Tend) => d.transaction('rw', d.tend, async () => { await d.tend.put({ ...t, updatedAt: stamp(Math.max(t.updatedAt, (await d.tend.get(t.id))?.updatedAt ?? 0)) }) })
export async function setMark(d: WillowDb, of: Habit | Routine | { id: string; size: null }, day: string, on: boolean) {
  await d.transaction('rw', d.tend, async () => {
    const id = markId(of.id, day), old = (await d.tend.get(id)) as Mark | undefined
    if (on ? old && !old.deletedAt : !old || old.deletedAt) return
    await d.tend.put({ type: 'mark', id, of: of.id, day, points: on ? (of.size ? POINTS[of.size] : 0) : old!.points, updatedAt: stamp(old?.updatedAt), deletedAt: on ? null : Date.now() })
  })
}
/** Moves on without it: a repeating task waits for its next day, any other one is deleted. */
export function skipTo(i: Item, from: string): string { let day = nextRepeat(i.day!, i.repeat!); while (day < from) day = nextRepeat(day, i.repeat!); return day }
/** Empty circles from today, and nothing old in the way. Returns how to undo it. */
export async function freshStart(d: WillowDb, today: string): Promise<() => Promise<void>> {
  let old: Item[] = [], before: Fresh | undefined
  await d.transaction('rw', d.items, d.tend, async () => {
    before = (await d.tend.get('fresh')) as Fresh | undefined
    await d.tend.put({ type: 'fresh', id: 'fresh', day: today, updatedAt: stamp(before?.updatedAt), deletedAt: null })
    old = await d.items.filter((i) => i.kind === 'task' && !i.done && !i.deletedAt && i.day !== null && i.day < today).toArray()
    for (const i of old) await update(d, i.id, i.repeat ? { day: skipTo(i, today) } : { day: null, start: null, end: null })
  })
  return () => d.transaction('rw', d.items, d.tend, async () => {
    const now = (await d.tend.get('fresh')) as Fresh
    await d.tend.put(before ? { ...before, updatedAt: stamp(now.updatedAt) } : { ...now, deletedAt: Date.now(), updatedAt: stamp(now.updatedAt) })
    for (const i of old) await update(d, i.id, { day: i.day, start: i.start, end: i.end })
  })
}
