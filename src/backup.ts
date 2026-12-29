import { stamp } from './actions'
import { SCHEMA_VERSION, type Settings, type WillowDb } from './db'
import { isDay } from './domain/dates'
import { KINDS, type Item } from './domain/items'
import { goodTend, type Tend } from './domain/tend'

export interface Backup { app: 'willow'; schema: number; exportedAt: string; items: Item[]; /** Missing in backups made before habits. */ tend?: Tend[]; settings: Settings[]; garden: Record<string, string> }
const GARDEN = 'willow-garden-sample-'
const ROUNDS = 600_000
const b64 = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s) }
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
async function keyFor(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  const raw = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}
export async function readAll(d: WillowDb): Promise<Backup> {
  const garden: Record<string, string> = {}
  if (typeof localStorage !== 'undefined') for (const k of Object.keys(localStorage)) if (k.startsWith(GARDEN)) garden[k] = localStorage.getItem(k)!
  return { app: 'willow', schema: SCHEMA_VERSION, exportedAt: new Date().toISOString(), items: await d.items.toArray(), tend: await d.tend.toArray(), settings: await d.settings.toArray(), garden }
}
/** The whole backup, locked with a password. Without the password nobody can read it, including us. */
export async function lockBackup(b: Backup, password: string) {
  if (password.length < 8) throw new Error('Use at least 8 characters.')
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12))
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFor(password, salt, ROUNDS), new TextEncoder().encode(JSON.stringify(b)))
  return JSON.stringify({ app: 'willow-backup', version: 1, iterations: ROUNDS, salt: b64(salt), iv: b64(iv), data: b64(new Uint8Array(data)) })
}
export async function openBackup(text: string, password: string): Promise<Backup> {
  let f: { app?: string; version?: number; iterations?: number; salt?: string; iv?: string; data?: string }
  try { f = JSON.parse(text) } catch { throw new Error('This is not a Willow backup.') }
  if (f?.app !== 'willow-backup' || f.version !== 1 || !f.salt || !f.iv || !f.data || !(Number(f.iterations) > 0 && Number(f.iterations) <= 5_000_000)) throw new Error('This is not a Willow backup.')
  let plain: ArrayBuffer
  try { plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(f.iv) }, await keyFor(password, unb64(f.salt), Number(f.iterations)), unb64(f.data)) } catch { throw new Error('That password does not open this backup.') }
  return check(JSON.parse(new TextDecoder().decode(plain)))
}
function check(b: Backup): Backup {
  if (b?.app !== 'willow' || !Array.isArray(b.items) || b.settings?.length !== 1) throw new Error('This backup is damaged.')
  if (b.schema > SCHEMA_VERSION) throw new Error('This backup is from a newer Willow. Update first.')
  for (const i of b.items) if (typeof i.id !== 'string' || typeof i.title !== 'string' || !KINDS.includes(i.kind) || (i.day !== null && !isDay(i.day)) || (i.start === null) !== (i.end === null)) throw new Error('This backup is damaged.')
  if (b.tend !== undefined && (!Array.isArray(b.tend) || !b.tend.every((t) => goodTend(t, t?.id)))) throw new Error('This backup is damaged.')
  return b
}
/** Replaces everything here with the backup, all at once or not at all. */
export async function restoreAll(d: WillowDb, b: Backup) {
  let syncing = false
  await d.transaction('rw', [d.items, d.tend, d.settings, d.device], async () => {
    syncing = (await d.device.get('sync')) !== undefined
    if (syncing) { // counts as a change made now, otherwise the other devices would bring the old things straight back
      if (b.tend) {
        const now = new Map((await d.tend.toArray()).map((t) => [t.id, t])), kept = new Set(b.tend.map((t) => t.id))
        await d.tend.bulkPut([...b.tend.map((t) => ({ ...t, updatedAt: stamp(Math.max(t.updatedAt, now.get(t.id)?.updatedAt ?? 0)) })), ...[...now.values()].filter((t) => !kept.has(t.id) && !t.deletedAt).map((t) => ({ ...t, deletedAt: Date.now(), updatedAt: stamp(t.updatedAt) }))])
      }
      const here = new Map((await d.items.toArray()).map((i) => [i.id, i])), back = new Set(b.items.map((i) => i.id)), old = await d.settings.get('main')
      await d.items.bulkPut([...b.items.map((i) => ({ ...i, updatedAt: stamp(Math.max(i.updatedAt, here.get(i.id)?.updatedAt ?? 0)) })), ...[...here.values()].filter((i) => !back.has(i.id) && !i.deletedAt).map((i) => ({ ...i, deletedAt: Date.now(), updatedAt: stamp(i.updatedAt) }))])
      await d.settings.bulkPut(b.settings.map((s) => ({ ...s, updatedAt: stamp(old?.updatedAt) })))
      return
    }
    await d.items.clear(); await d.settings.clear()
    if (b.tend) { await d.tend.clear(); await d.tend.bulkPut(b.tend) } // an older backup knows no habits, so the ones here stay
    await d.items.bulkPut(b.items); await d.settings.bulkPut(b.settings)
  })
  if (typeof localStorage !== 'undefined') for (const [k, v] of Object.entries(b.garden ?? {})) if (k.startsWith(GARDEN)) localStorage.setItem(k, syncing && k.includes('-at-') ? String(Date.now()) : v)
}
