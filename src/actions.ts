import type { WillowDb } from './db'
import { localDay } from './domain/dates'
import { newItem, nextRepeat, type Item } from './domain/items'

/** Always later than the last change, even when another device's clock runs ahead. */
export const stamp = (before = 0) => Math.max(Date.now(), before + 1)
export const update = (d: WillowDb, id: string, change: Partial<Item>) => d.items.update(id, (i) => { Object.assign(i, change, { updatedAt: stamp(i.updatedAt) }) })
export const remove = (d: WillowDb, id: string) => update(d, id, { deletedAt: Date.now() })
export const restore = (d: WillowDb, id: string) => update(d, id, { deletedAt: null })

/** Ticks a task. A repeating one leaves its next copy behind; unticking takes that copy away again. */
export async function setDone(d: WillowDb, id: string, done: boolean) {
  await d.transaction('rw', d.items, async () => {
    const i = await d.items.get(id)
    if (!i || i.done === done) return
    const now = Date.now(), late = !done && i.doneAt !== null && localDay(new Date(i.doneAt)) !== localDay(new Date(now))
    await update(d, id, { done, doneAt: done ? now : null, ...(late ? { undone: { was: i.doneAt!, at: now } } : {}) })
    if (!i.repeat || !i.day) return
    const day = nextRepeat(i.day, i.repeat), copyId = `${i.id.slice(0, 36)}@${day}`, old = await d.items.get(copyId)
    if (done && (!old || old.deletedAt)) await d.items.put(newItem({ ...i, id: copyId, day, done: false, doneAt: null, undone: null, topDay: null, subtasks: i.subtasks.map((s) => ({ ...s, done: false })), createdAt: Date.now(), updatedAt: stamp(old?.updatedAt), deletedAt: null }))
    else if (!done && old && !old.done) await remove(d, copyId)
  })
}
/** At most three a day. Returns false when the three are taken. */
export async function setTop(d: WillowDb, id: string, day: string, on: boolean) {
  return d.transaction('rw', d.items, async () => {
    if (on && (await d.items.filter((i) => i.topDay === day && !i.deletedAt && i.id !== id).count()) >= 3) return false
    await update(d, id, { topDay: on ? day : null })
    return true
  })
}
