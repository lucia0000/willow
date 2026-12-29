import 'fake-indexeddb/auto'
import { beforeEach, expect, it } from 'vitest'
import { remove, update } from './actions'
import { restoreAll, readAll } from './backup'
import { DEFAULTS, WillowDb } from './db'
import { newItem, type Item } from './domain/items'
import { Cloudbase, readConnection, signIn, SyncError, type Account } from './firebase'
import { entries, total, type Habit } from './domain/tend'
import { saveTend, seed, setMark } from './tending'
import { gardenAt, syncOnce, turnOff, turnOn } from './sync'

/** A small stand-in for Firebase that answers in the same shapes. */
class FakeFirebase {
  docs = new Map<string, { fields: any; updateTime: string }>(); clock = 0; online = true; sent: string[] = []; calls = 0; before: null | (() => Promise<void>) = null; reject = 0
  time() { return new Date(1.8e12 + ++this.clock).toISOString() }
  fetch = (async (url: string, o: { body: string; headers: Record<string, string> }) => {
    this.calls++
    if (!this.online) throw new TypeError('Failed to fetch')
    const answer = (json: unknown, status = 200) => new Response(JSON.stringify(json), { status }), bad = (status: number, s: string) => answer({ error: { status: s, message: s } }, status)
    if (url.includes('signInWithPassword')) { const b = JSON.parse(o.body); return b.password === 'right' ? answer({ localId: 'me', refreshToken: 'r1' }) : bad(400, 'INVALID_LOGIN_CREDENTIALS') }
    if (url.includes('securetoken')) return new URLSearchParams(o.body).get('refresh_token') === 'r1' ? answer({ id_token: 't', refresh_token: 'r1', expires_in: '3600' }) : bad(400, 'INVALID_REFRESH_TOKEN')
    if (this.reject) return bad(this.reject, 'X')
    if (o.headers.Authorization !== 'Bearer t') return bad(401, 'UNAUTHENTICATED')
    const b = JSON.parse(o.body), doc = (name: string) => ({ name, ...this.docs.get(name)! })
    if (url.endsWith(':runQuery')) {
      const q = b.structuredQuery, key = (n: string) => `${this.docs.get(n)!.fields.s.timestampValue} ${n}`, at = q.startAt && `${q.startAt.values[0].timestampValue} ${q.startAt.values[1].referenceValue}`
      const names = [...this.docs.keys()].sort((x, y) => (key(x) < key(y) ? -1 : 1)).filter((n) => !at || key(n) > at).slice(0, q.limit)
      return answer(names.length ? names.map((n) => ({ document: doc(n), readTime: 'x' })) : [{ readTime: 'x' }])
    }
    if (url.endsWith(':batchGet')) { const r = b.documents.map((n: string) => (this.docs.has(n) ? { found: doc(n) } : { missing: n })); const f = this.before; this.before = null; if (f) await f(); return answer(r) }
    if (url.endsWith(':commit')) {
      if (b.writes.length > 500) return bad(400, 'INVALID_ARGUMENT')
      for (const w of b.writes) { const has = this.docs.get(w.update.name); if (w.currentDocument.exists === false ? has : has?.updateTime !== w.currentDocument.updateTime) return bad(400, 'FAILED_PRECONDITION') }
      const t = this.time(); this.sent.push(o.body)
      for (const w of b.writes) this.docs.set(w.update.name, { fields: { ...w.update.fields, s: { timestampValue: t } }, updateTime: t })
      return answer({})
    }
    return bad(404, 'NOT_FOUND')
  }) as unknown as typeof fetch
}
const store = () => { const m = new Map<string, string>(); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, String(v)) } } }
const account: Account = { apiKey: 'k', projectId: 'p', uid: 'me', email: 'a@b.c', refreshToken: 'r1' }
let fb: FakeFirebase, n = 0
async function device() {
  const d = new WillowDb(`s${n++}`), st = store(), cloud = new Cloudbase(account, fb.fetch); await d.settings.put({ ...DEFAULTS, name: 'x' }); await turnOn(d, account)
  return { d, st, sync: (v = '1') => syncOnce(d, cloud, v, st), titles: async () => (await d.items.toArray()).filter((i) => !i.deletedAt).map((i) => i.title).sort() }
}
const task = (title: string, part: Partial<Item> = {}) => newItem({ kind: 'task', title, ...part })
beforeEach(() => { fb = new FakeFirebase() })

it('two devices end up with the same things, in both directions', async () => {
  const a = await device(), b = await device(); await a.d.items.put(task('phone')); await b.d.items.put(task('ipad ñ'))
  await a.sync(); await b.sync(); await a.sync()
  expect(await a.titles()).toEqual(['ipad ñ', 'phone']); expect(await b.titles()).toEqual(['ipad ñ', 'phone'])
  expect(await a.d.items.toArray()).toEqual(await b.d.items.toArray())
})
it('the newest change wins and the older one does not come back', async () => {
  const a = await device(), b = await device(), t = task('one', { updatedAt: 1000 }); await a.d.items.put(t); await a.sync(); await b.sync()
  await a.d.items.update(t.id, { title: 'older', updatedAt: 2000 }); await b.d.items.update(t.id, { title: 'newer', updatedAt: 3000 })
  await b.sync(); await a.sync(); await b.sync(); expect([await a.titles(), await b.titles()]).toEqual([['newer'], ['newer']])
  await a.d.items.update(t.id, { title: 'late but older', updatedAt: 2500 }); await a.sync(); await b.sync(); expect(await b.titles()).toEqual(['newer'])
})
it('deleting reaches the other device and stays deleted', async () => {
  const a = await device(), b = await device(), t = task('gone'); await a.d.items.put(t); await a.sync(); await b.sync(); await remove(b.d, t.id); await b.sync(); await a.sync()
  expect(await a.titles()).toEqual([]); await a.sync(); await b.sync(); expect(await b.titles()).toEqual([])
})
it('a change still wins when the other device has a clock that runs ahead', async () => {
  const a = await device(), b = await device(), t = task('future', { updatedAt: Date.now() + 9e6 }); await a.d.items.put(t); await a.sync(); await b.sync()
  await update(b.d, t.id, { title: 'mine' }); await b.sync(); await a.sync(); expect(await a.titles()).toEqual(['mine'])
})
it('offline changes wait and are sent later', async () => {
  const a = await device(), b = await device(); await a.sync(); fb.online = false; await a.d.items.put(task('train'))
  await expect(a.sync()).rejects.toMatchObject({ why: 'offline' }); expect(await a.titles()).toEqual(['train'])
  fb.online = true; await a.sync(); await b.sync(); expect(await b.titles()).toEqual(['train'])
})
it('a write from another device in the same moment is never overwritten', async () => {
  const a = await device(), b = await device(), t = task('one', { updatedAt: 1000 }); await a.d.items.put(t); await a.sync(); await b.sync()
  await a.d.items.update(t.id, { title: 'a', updatedAt: 2000 }); await b.d.items.update(t.id, { title: 'b', updatedAt: 3000 })
  fb.before = async () => { await b.sync() }
  await expect(a.sync()).rejects.toMatchObject({ why: 'busy' }); await a.sync(); expect([await a.titles(), await b.titles()]).toEqual([['b'], ['b']])
})
it('many things arrive complete, and a quiet round costs one call', async () => {
  const a = await device(), b = await device(); await a.d.items.bulkPut(Array.from({ length: 750 }, (_, i) => task(`t${i}`))); await a.sync(); await b.sync()
  expect(await b.d.items.count()).toBe(750); await a.sync(); const before = fb.calls; await a.sync(); expect(fb.calls - before).toBe(1)
})
it('a new device does not overwrite the shared settings or garden', async () => {
  const a = await device(), b = await device(), G = 'willow-garden-sample-2-'
  await a.d.settings.put({ ...DEFAULTS, name: 'Lucia', wake: 400, updatedAt: 5 }); a.st.setItem(`${G}0`, '[["oak",1,1,0,1]]'); a.st.setItem(`${G}land`, '12'); await a.sync()
  await b.d.settings.put({ ...DEFAULTS, name: 'new', updatedAt: 99 }); b.st.setItem(`${G}0`, '[]'); b.st.setItem(gardenAt(0), '99'); await b.sync()
  expect((await b.d.settings.get('main'))!.name).toBe('Lucia'); expect(b.st.m.get(`${G}0`)).toBe('[["oak",1,1,0,1]]'); expect(b.st.m.get(`${G}land`)).toBe('12')
  b.st.setItem(`${G}0`, '[["rose",2,2,0,1]]'); b.st.setItem(gardenAt(0), '100'); await b.d.settings.put({ ...(await b.d.settings.get('main'))!, wake: 420, updatedAt: 100 }); await b.sync(); await a.sync()
  expect(a.st.m.get(`${G}0`)).toContain('rose'); expect((await a.d.settings.get('main'))!.wake).toBe(420)
})
it('only the listed kinds leave the device, and never the passcode or sign-in', async () => {
  const a = await device(); await a.d.device.put({ key: 'passcode', value: { salt: 'SALTY', hash: 'HASHY', iterations: 1 } })
  await a.d.items.bulkPut([task('fine'), { ...task('SECRET mood'), kind: 'mood' as never }, { ...task('SECRET journal'), kind: 'journal' as never }]); await a.sync()
  const all = fb.sent.join(); expect(all).toContain('fine'); expect(all).not.toMatch(/SECRET|SALTY|HASHY|r1|a@b\.c/)
  expect((await readAll(a.d)) as object).not.toHaveProperty('device')
})
it('bringing back a backup reaches the other device instead of being undone', async () => {
  const a = await device(), b = await device(), t = task('kept', { updatedAt: 1000 }); await a.d.items.put(t); await a.sync(); await b.sync(); const saved = await readAll(a.d)
  await update(b.d, t.id, { title: 'changed' }); await b.d.items.put(task('extra')); await b.sync(); await a.sync(); expect(await a.titles()).toEqual(['changed', 'extra'])
  await restoreAll(a.d, saved); await a.sync(); await b.sync(); expect([await a.titles(), await b.titles()]).toEqual([['kept'], ['kept']])
})
it('damaged copies are ignored, and a new version looks again', async () => {
  const a = await device(), t = task('ok'), name = (id: string) => `projects/p/databases/(default)/documents/users/me/things/${id}`, put = (id: string, d: string) => fb.docs.set(name(id), { fields: { d: { stringValue: d }, u: { integerValue: '9' }, s: { timestampValue: fb.time() } }, updateTime: 'z' })
  put('i:bad', '{oops'); put('i:other', JSON.stringify({ ...t, id: 'different' })); put('g:0', '{"plants":"nope"}'); await a.sync(); expect(await a.titles()).toEqual([])
  fb.docs.get(name('i:bad'))!.fields.d.stringValue = JSON.stringify({ ...t, id: 'bad' }); await a.sync('1'); expect(await a.titles()).toEqual([]); await a.sync('2'); expect(await a.titles()).toEqual(['ok'])
})
it('stopping keeps everything, and joining again does not double it', async () => {
  const a = await device(); await a.d.items.put(task('still here')); await a.sync(); await turnOff(a.d); expect(await a.titles()).toEqual(['still here']); expect(await a.d.device.get('sync')).toBeUndefined()
  await turnOn(a.d, account); await a.sync(); expect(await a.titles()).toEqual(['still here']); expect([...fb.docs.keys()].filter((k) => k.includes('/i:')).length).toBe(1)
})
it('says what is wrong', async () => {
  const a = await device(); fb.reject = 403; await expect(a.sync()).rejects.toMatchObject({ why: 'refused' }); fb.reject = 429; await expect(a.sync()).rejects.toMatchObject({ why: 'limit' })
  await expect(new Cloudbase({ ...account, refreshToken: 'old' }, fb.fetch).since(null)).rejects.toMatchObject({ why: 'signin' })
  await expect(signIn(account, 'a@b.c', 'wrong', fb.fetch)).rejects.toBeInstanceOf(SyncError); expect((await signIn(account, 'a@b.c', 'right', fb.fetch)).uid).toBe('me')
})
it('finds the connection settings in what Firebase shows', () => {
  const want = { apiKey: 'AIza_x-1', projectId: 'willow-1' }
  expect(readConnection('const firebaseConfig = {\n  apiKey: "AIza_x-1",\n  authDomain: "willow-1.firebaseapp.com",\n  projectId: "willow-1",\n};')).toEqual(want)
  expect(readConnection('{"apiKey":"AIza_x-1","projectId":"willow-1"}')).toEqual(want); expect(readConnection('apiKey: “AIza_x-1”, projectId: “willow-1”')).toEqual(want); expect(readConnection('hello')).toBeNull()
})
it('an older Willow opens in the new one with everything still there', async () => {
  const { default: Dexie } = await import('dexie'), old = new Dexie('upgrade'); old.version(1).stores({ items: 'id, day, kind, updatedAt', settings: 'id', device: 'key' })
  await old.table('items').put(task('from before')); await old.table('settings').put({ ...DEFAULTS, name: 'L' }); old.close()
  const now = new WillowDb('upgrade'); expect((await now.items.toArray())[0]!.title).toBe('from before'); expect((await now.settings.get('main'))!.name).toBe('L'); expect(await now.synced.count()).toBe(0)
})
it('habits, routines and ticks reach the other device, once each', async () => {
  const a = await device(), b = await device(); await seed(a.d); await seed(b.d); const gym = (await a.d.tend.get('habit-gym')) as Habit
  await saveTend(a.d, { ...gym, times: 6 }); await setMark(a.d, gym, '2026-12-30', true); await setMark(b.d, gym, '2026-12-30', true)
  await a.sync(); await b.sync(); await a.sync(); const all = await a.d.tend.toArray()
  expect(all).toEqual(await b.d.tend.toArray()); expect(all.length).toBe(11); expect(((await b.d.tend.get('habit-gym')) as Habit).times).toBe(6); expect(total(entries([], all))).toBe(10)
  await setMark(b.d, gym, '2026-12-30', false); await saveTend(b.d, { ...((await b.d.tend.get('habit-running')) as Habit), deletedAt: 1 }); await b.sync(); await a.sync()
  expect(total(entries([], await a.d.tend.toArray()))).toBe(0); expect((await a.d.tend.get('habit-running'))!.deletedAt).toBe(1); const sent = fb.sent.length; await a.sync(); await b.sync(); expect(fb.sent.length).toBe(sent)
})
it('private or damaged records are neither sent nor taken in', async () => {
  const a = await device(), b = await device(); await a.d.tend.put({ type: 'mood', id: 'm', text: 'secretfeeling', updatedAt: 5, deletedAt: null } as never); await a.sync(); expect(fb.sent.join()).not.toContain('secretfeeling')
  const cloud = new Cloudbase(account, fb.fetch); await cloud.push([{ id: 't:m', u: 9, d: JSON.stringify({ type: 'mood', id: 'm', updatedAt: 9, deletedAt: null }) }, { id: 't:habit-x', u: 9, d: JSON.stringify({ type: 'habit', id: 'habit-x', title: 'x', times: 99, size: 'small', order: 1, updatedAt: 9, deletedAt: null }) }])
  await b.sync(); expect(await b.d.tend.count()).toBe(0)
})
it('restoring a backup while syncing brings habits back everywhere', async () => {
  const a = await device(), b = await device(); await seed(a.d); const saved = await readAll(a.d); await a.sync(); await b.sync()
  await saveTend(b.d, { ...((await b.d.tend.get('habit-gym')) as Habit), deletedAt: 1 }); await b.sync(); await a.sync(); await restoreAll(a.d, saved); await a.sync(); await b.sync(); expect((await b.d.tend.get('habit-gym'))!.deletedAt).toBeNull()
})
