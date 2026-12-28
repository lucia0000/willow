import 'fake-indexeddb/auto'
import { beforeEach, expect, it } from 'vitest'
import { remove, setDone, setTop } from './actions'
import { lockBackup, openBackup, readAll, restoreAll } from './backup'
import { DEFAULTS, WillowDb } from './db'
import { newItem } from './domain/items'
import { hashPasscode, tryUnlock } from './passcode'

let d: WillowDb, n = 0
beforeEach(() => { d = new WillowDb(`t${n++}`) })
it('a backup comes back exactly, and only with the right password', async () => {
  await d.settings.put({ ...DEFAULTS, name: 'Test' }); await d.items.bulkPut([newItem({ kind: 'task', title: 'Ñandú – tema 4', day: '2026-12-28' }), newItem({ kind: 'event', title: 'Class', day: '2026-12-29', start: 540, end: 660 })])
  await d.device.put({ key: 'lastBackupAt', value: 1 })
  const before = await readAll(d), file = await lockBackup(before, 'long password')
  expect(file).not.toContain('tema'); expect(file).not.toContain('Test')
  await expect(openBackup(file, 'wrong password')).rejects.toThrow('does not open'); await expect(openBackup('{}', 'x')).rejects.toThrow('not a Willow'); await expect(lockBackup(before, 'short')).rejects.toThrow()
  const e = new WillowDb(`t${n++}`); await e.items.put(newItem({ kind: 'task', title: 'old' })); await restoreAll(e, await openBackup(file, 'long password'))
  const after = await readAll(e); expect(after.items).toEqual(before.items); expect(after.settings).toEqual(before.settings); expect(await e.device.count()).toBe(0)
})
it('a repeating task leaves its next copy, and unticking takes it back', async () => {
  const t = newItem({ kind: 'task', title: 'Cards', day: '2026-12-28', repeat: 'daily' }); await d.items.put(t)
  const open = async () => (await d.items.toArray()).filter((i) => !i.done && !i.deletedAt).map((i) => i.day)
  await setDone(d, t.id, true); await setDone(d, t.id, true); expect(await open()).toEqual(['2026-12-29'])
  await setDone(d, t.id, false); expect(await open()).toEqual(['2026-12-28']); await setDone(d, t.id, true); expect(await open()).toEqual(['2026-12-29'])
})
it('the top 3 stays at three', async () => {
  const all = [1, 2, 3, 4].map((x) => newItem({ kind: 'task', title: `${x}` })); await d.items.bulkPut(all)
  for (const i of all.slice(0, 3)) expect(await setTop(d, i.id, '2026-12-28', true)).toBe(true)
  expect(await setTop(d, all[3]!.id, '2026-12-28', true)).toBe(false); await remove(d, all[0]!.id); expect(await setTop(d, all[3]!.id, '2026-12-28', true)).toBe(true)
})
it('the lock opens only with the passcode and slows guessing', async () => {
  await d.device.put({ key: 'passcode', value: await hashPasscode('2468') })
  for (let i = 0; i < 5; i++) expect((await tryUnlock(d, '0000', 1000)).ok).toBe(false)
  expect(await tryUnlock(d, '2468', 2000)).toEqual({ ok: false, waitUntil: 31000 }); expect(await tryUnlock(d, '2468', 32000)).toEqual({ ok: true })
})
