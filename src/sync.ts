import type { SyncedRow, SyncRow, WillowDb, Settings } from './db'
import { isDay } from './domain/dates'
import type { Item } from './domain/items'
import { goodTend, type Tend } from './domain/tend'
import { Cloudbase, SyncError, type Account, type Cloud, type Cursor } from './firebase'

/**
 * What may leave this device. Journal, mood, health, documents, photos and anything made from them
 * must never be added here. A new kind of thing stays on the device until it is listed.
 */
export const SYNCED_KINDS: readonly string[] = ['task', 'event', 'note', 'expense', 'idea', 'link']
/** Of habits and routines, only these. A tick is a name and a day, never why or how it felt. */
export const SYNCED_TEND: readonly string[] = ['habit', 'routine', 'mark', 'fresh']
const GARDEN = 'willow-garden-sample-2-', SIZES = [0, 1, 2]
const TOO_BIG = 900_000, BATCH = 100
type Out = Omit<Cloud, 's'>
type Store = Pick<Storage, 'getItem' | 'setItem'>

const goodItem = (i: Item, id: string) => i?.id === id && typeof i.title === 'string' && SYNCED_KINDS.includes(i.kind) && Number.isFinite(i.updatedAt) && (i.day === null || isDay(i.day)) && (i.start === null) === (i.end === null) && Array.isArray(i.subtasks)
const parse = (s: string) => { try { return JSON.parse(s) } catch { return null } }

export const gardenAt = (n: number) => `${GARDEN}at-${n}`
function readGarden(st: Store, n: number): Out | null {
  const plants = st.getItem(GARDEN + n); if (!plants) return null
  return { id: `g:${n}`, u: Number(st.getItem(gardenAt(n))) || 1, d: JSON.stringify({ plants, land: n === 0 ? st.getItem(`${GARDEN}land`) : null }) }
}
function writeGarden(st: Store, c: Cloud) {
  const n = Number(c.id.slice(2)), g = parse(c.d)
  if (!SIZES.includes(n) || typeof g?.plants !== 'string' || !Array.isArray(parse(g.plants))) return
  if (typeof g.land === 'string') st.setItem(`${GARDEN}land`, g.land)
  st.setItem(gardenAt(n), String(c.u)); st.setItem(GARDEN + n, g.plants) // the plants last: an open garden redraws on that one
}

/** Takes in copies from the database. The newest change wins; on the first join the shared settings and garden win. */
async function take(d: WillowDb, st: Store, list: Cloud[], joining: boolean) {
  await d.transaction('rw', [d.items, d.tend, d.settings, d.synced, d.device], async () => {
    if (!(await d.device.get('sync'))) return // turned off meanwhile
    for (const c of list) {
      const id = c.id.slice(2)
      if (c.id.startsWith('i:')) {
        const theirs = parse(c.d) as Item, mine = await d.items.get(id)
        if (!goodItem(theirs, id)) continue
        if (!mine || c.u > mine.updatedAt) await d.items.put({ ...theirs, updatedAt: c.u })
      } else if (c.id.startsWith('t:')) {
        const theirs = parse(c.d) as Tend, mine = await d.tend.get(id)
        if (!goodTend(theirs, id) || !SYNCED_TEND.includes(theirs.type)) continue
        if (!mine || c.u > mine.updatedAt) await d.tend.put({ ...theirs, updatedAt: c.u })
      } else if (c.id === 's:main') {
        const theirs = parse(c.d) as Settings, mine = await d.settings.get('main')
        if (theirs?.id !== 'main') continue
        if (joining || !mine || c.u > (mine.updatedAt ?? 0)) await d.settings.put({ ...theirs, updatedAt: c.u })
      } else if (c.id.startsWith('g:')) {
        const mine = readGarden(st, Number(id)); if (joining || !mine || c.u > mine.u) writeGarden(st, c)
      } else continue
      await d.synced.put({ id: c.id, u: c.u })
    }
  })
}
/** What changed here since the database last had it. */
async function changed(d: WillowDb, st: Store): Promise<Out[]> {
  const known = new Map((await d.synced.toArray()).map((r: SyncedRow) => [r.id, r.u])), all: Out[] = []
  for (const i of await d.items.toArray()) if (SYNCED_KINDS.includes(i.kind) && known.get(`i:${i.id}`) !== i.updatedAt) all.push({ id: `i:${i.id}`, u: i.updatedAt, d: JSON.stringify(i) })
  for (const t of await d.tend.toArray()) if (SYNCED_TEND.includes(t.type) && known.get(`t:${t.id}`) !== t.updatedAt) all.push({ id: `t:${t.id}`, u: t.updatedAt, d: JSON.stringify(t) })
  const s = await d.settings.get('main')
  if (s && known.get('s:main') !== (s.updatedAt ?? 0)) all.push({ id: 's:main', u: s.updatedAt ?? 0, d: JSON.stringify(s) })
  for (const n of SIZES) { const g = readGarden(st, n); if (g && known.get(g.id) !== g.u) all.push(g) }
  return all
}

export interface Result { tooBig: number }
/** One full round: take in what is new, then send what changed here. */
export async function syncOnce(d: WillowDb, cloud: Cloudbase, version: string, st: Store = localStorage): Promise<Result> {
  const row = await d.device.get('sync') as SyncRow | undefined; if (!row) return { tooBig: 0 }
  const joining = !row.value.joined
  // A new Willow may understand things an older one skipped, so it looks at everything once more.
  let cursor: Cursor | null = row.value.version === version ? row.value.cursor : null
  for (;;) {
    const page = await cloud.since(cursor); await take(d, st, page, joining)
    const last = page.at(-1); if (last) cursor = { s: last.s, id: last.id }
    if (page.length < 300) break
  }
  await keep(d, { cursor, version, joined: true })
  const out = await changed(d, st), fits = out.filter((x) => x.d.length < TOO_BIG / 3 || new Blob([x.d]).size < TOO_BIG)
  for (let n = 0; n < fits.length; n += BATCH) {
    const part = fits.slice(n, n + BATCH), newer = await cloud.push(part), lost = new Set(newer.map((c) => c.id))
    await d.transaction('rw', [d.synced, d.device], async () => { if (await d.device.get('sync')) await d.synced.bulkPut(part.filter((x) => !lost.has(x.id)).map((x) => ({ id: x.id, u: x.u }))) })
    await take(d, st, newer, false)
  }
  await keep(d, { last: Date.now() })
  return { tooBig: out.length - fits.length }
}
async function keep(d: WillowDb, part: Partial<SyncRow['value']>) {
  await d.transaction('rw', d.device, async () => { const r = await d.device.get('sync') as SyncRow | undefined; if (r) await d.device.put({ key: 'sync', value: { ...r.value, ...part } }) })
}
export async function turnOn(d: WillowDb, account: Account) {
  await d.transaction('rw', [d.device, d.synced], async () => {
    const old = await d.device.get('sync') as SyncRow | undefined
    // Signing in again to the same account carries on where it was.
    if (old && old.value.account.uid === account.uid && old.value.account.projectId === account.projectId) return d.device.put({ key: 'sync', value: { ...old.value, account } })
    await d.synced.clear()
    return d.device.put({ key: 'sync', value: { account, cursor: null, joined: false, last: null, version: '' } })
  })
}
/** Stops syncing here. Everything stays on this device and in the database. */
export const turnOff = (d: WillowDb) => d.transaction('rw', [d.device, d.synced], async () => { await d.device.delete('sync'); await d.synced.clear() })

// ---------- running by itself while Willow is open ----------
export type Status = { state: 'idle' | 'working' } | { state: 'trouble'; error: SyncError }
let status: Status = { state: 'idle' }, running: Promise<void> | null = null, again = false, base: { of: string; cloud: Cloudbase } | null = null
const watchers = new Set<() => void>()
const tell = (s: Status) => { status = s; watchers.forEach((f) => f()) }
export const watchStatus = (f: () => void) => { watchers.add(f); return () => { watchers.delete(f) } }
export const getStatus = () => status

async function round(d: WillowDb, version: string) {
  const row = await d.device.get('sync') as SyncRow | undefined; if (!row) return tell({ state: 'idle' })
  const a = row.value.account, of = `${a.projectId} ${a.uid} ${a.refreshToken}`
  if (base?.of !== of) base = { of, cloud: new Cloudbase(a, (...x) => fetch(...x), async (refreshToken) => { if (base) base.of = `${a.projectId} ${a.uid} ${refreshToken}`; await keep(d, { account: { ...a, refreshToken } }) }) }
  tell({ state: 'working' })
  for (let n = 1; ; n++) {
    try {
      const r = await syncOnce(d, base.cloud, version)
      return tell(r.tooBig ? { state: 'trouble', error: new SyncError('other', 'One very long note is too big to sync. It is safe on this device.') } : { state: 'idle' })
    } catch (e) {
      if (e instanceof SyncError && e.why === 'busy' && n < 3) { await new Promise((ok) => setTimeout(ok, 400 * n)); continue }
      return tell({ state: 'trouble', error: e instanceof SyncError ? e : new SyncError('other', 'Sync stopped unexpectedly.') })
    }
  }
}
/** Starts a round, or asks the running one to go once more. Only one window syncs at a time. */
export function syncNow(d: WillowDb, version: string): Promise<void> {
  if (running) { again = true; return running }
  const go = async () => { do { again = false; await round(d, version) } while (again) }
  running = (async () => { try { await (navigator.locks ? navigator.locks.request('willow-sync', go) : go()) } finally { running = null } })()
  return running
}
