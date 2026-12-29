import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { remove, setDone, update } from './actions'
import { lockBackup, openBackup, readAll, restoreAll } from './backup'
import { DEFAULTS, WillowDb } from './db'
import { newItem, type Item } from './domain/items'
import { entries, eveningDay, FIRST, goodTend, isMarked, total, weekCount, type Habit, type Routine } from './domain/tend'
import { freshStart, saveTend, seed, setMark, skipTo } from './tending'

let d: WillowDb, n = 0
const at = (s: string) => vi.setSystemTime(new Date(`${s}:00`)), points = async () => entries(await d.items.toArray(), await d.tend.toArray()), sum = async () => total(await points())
const task = async (part: Partial<Item> = {}) => { const t = newItem({ kind: 'task', title: 'Notes', ...part }); await d.items.put(t); return t }
beforeEach(async () => { vi.useFakeTimers({ toFake: ['Date'] }); at('2026-12-30T10:00'); d = new WillowDb(`h${n++}`); await seed(d) })
afterEach(() => { vi.useRealTimers() })
const gym = async () => (await d.tend.get('habit-gym')) as Habit

it('starts with her seven habits and three routines, once, and deleted ones stay away', async () => {
  expect(FIRST.every((t) => goodTend(t, t.id))).toBe(true); expect(await d.tend.count()).toBe(10)
  await saveTend(d, { ...(await gym()), deletedAt: 5 }); await seed(d); expect(await d.tend.count()).toBe(10); expect((await gym()).deletedAt).toBe(5)
})
it('a phone that already has Willow 0.4.0 keeps everything when it updates', async () => {
  const old = new Dexie('upgrade'); old.version(1).stores({ items: 'id, day, kind, updatedAt', settings: 'id', device: 'key' }); old.version(2).stores({ synced: 'id' })
  const t = newItem({ kind: 'task', title: 'Old', day: '2026-12-28', done: true, doneAt: new Date('2026-12-28T12:00:00').getTime() }); await old.table('items').put(t); await old.table('settings').put({ ...DEFAULTS, name: 'L' }); await old.table('device').put({ key: 'lastBackupAt', value: 3 }); old.close()
  const now = new WillowDb('upgrade'); await seed(now); expect(await now.items.toArray()).toEqual([t]); expect((await now.settings.get('main'))!.name).toBe('L'); expect(await now.device.count()).toBe(1); expect(await now.tend.count()).toBe(10)
  expect(total(entries(await now.items.toArray(), await now.tend.toArray()))).toBe(0) // done before points existed
})
it('small gives 5, medium 10 and big 25, and unticking takes them back', async () => {
  const [a, b, c] = [await task({ size: 'small' }), await task(), await task({ size: 'big' })]
  for (const t of [a, b, c]) await setDone(d, t.id, true); expect(await sum()).toBe(40)
  await setDone(d, c.id, false); expect(await sum()).toBe(15); await remove(d, a.id); expect(await sum()).toBe(15)
  await setMark(d, await gym(), '2026-12-30', true); await setMark(d, await gym(), '2026-12-30', true); expect(await sum()).toBe(25)
  await setMark(d, await gym(), '2026-12-30', false); expect(await sum()).toBe(15); await setMark(d, (await d.tend.get('routine-morning')) as Routine, '2026-12-30', true); expect(await sum()).toBe(25)
})
it('unticking on a later day shows why the points went down, and ticking again adds them once', async () => {
  const t = await task(); await setDone(d, t.id, true); at('2026-12-31T09:00'); await setDone(d, t.id, false)
  expect((await points()).map((e) => [e.day, e.what, e.points])).toEqual([['2026-12-31', 'Unticked', -10], ['2026-12-30', 'Task, medium', 10]]); expect(await sum()).toBe(0)
  await setDone(d, t.id, true); expect(await sum()).toBe(10); expect(new Set((await points()).map((e) => e.id)).size).toBe(3)
})
it('changing what a habit gives does not change old ticks', async () => {
  await setMark(d, await gym(), '2026-12-29', true); await saveTend(d, { ...(await gym()), size: 'big' }); expect(await sum()).toBe(10)
  await setMark(d, await gym(), '2026-12-30', true); expect(await sum()).toBe(35); await saveTend(d, { ...(await gym()), deletedAt: 1 }); expect(await sum()).toBe(35); expect((await points())[0]!.title).toBe('Gym')
})
it('counts Monday to Sunday, also across the new year', async () => {
  for (const day of ['2026-12-27', '2026-12-28', '2027-01-03', '2027-01-04']) await setMark(d, await gym(), day, true)
  const all = await d.tend.toArray(); expect(weekCount(all, 'habit-gym', '2026-12-30')).toBe(2); expect(weekCount(all, 'habit-gym', '2027-01-04')).toBe(1)
})
it('the evening belongs to the day before until 5:00', () => { expect(eveningDay('2027-01-01', 299)).toBe('2026-12-31'); expect(eveningDay('2027-01-01', 300)).toBe('2027-01-01') })
it('a fresh start clears old tasks and circles but no points, and can be undone', async () => {
  const old = await task({ day: '2026-12-28', start: 600, end: 660 }), daily = await task({ day: '2026-12-27', repeat: 'daily' }), now = await task({ day: '2026-12-30' }), event = newItem({ kind: 'event', title: 'Class', day: '2026-12-28' }); await d.items.put(event)
  await setMark(d, await gym(), '2026-12-28', true); await setMark(d, await gym(), '2026-12-30', true)
  const days = async () => (await d.items.bulkGet([old.id, daily.id, now.id, event.id])).map((i) => [i!.day, i!.start]), count = async () => weekCount(await d.tend.toArray(), 'habit-gym', '2026-12-30')
  const before = await days(), undo = await freshStart(d, '2026-12-30')
  expect(await days()).toEqual([[null, null], ['2026-12-30', null], ['2026-12-30', null], ['2026-12-28', null]]); expect(await count()).toBe(1); expect(await sum()).toBe(20); expect(isMarked(await d.tend.toArray(), 'habit-gym', '2026-12-28')).toBe(true)
  await undo(); expect(await days()).toEqual(before); expect(await count()).toBe(2)
})
it('skipping a repeating task lands on its next day', () => { expect(skipTo(newItem({ kind: 'task', title: 'x', day: '2026-12-01', repeat: 'weekly' }), '2026-12-31')).toBe('2027-01-05') })
it('backups carry habits and points, and an older backup leaves them alone', async () => {
  await setMark(d, await gym(), '2026-12-30', true); await d.settings.put(DEFAULTS); const b = await openBackup(await lockBackup(await readAll(d), 'long password'), 'long password'), all = await d.tend.toArray()
  const e = new WillowDb(`h${n++}`); await seed(e); await restoreAll(e, b); expect(await e.tend.toArray()).toEqual(all)
  const { tend: _, ...older } = b; await restoreAll(e, { ...older, schema: 1 }); expect(await e.tend.toArray()).toEqual(all)
  await expect(openBackup(await lockBackup({ ...b, tend: [{ type: 'habit', id: 'x' } as never] }, 'long password'), 'long password')).rejects.toThrow('damaged')
})
it('a late change on a task still syncs, because its time always moves on', async () => { const t = await task({ updatedAt: Date.now() + 9e6 }); await update(d, t.id, { place: 'Library' }); expect((await d.items.get(t.id))!.updatedAt).toBeGreaterThan(t.updatedAt) })
