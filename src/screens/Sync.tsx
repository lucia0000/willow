import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { db, type SyncRow } from '../db'
import { readConnection, signIn } from '../firebase'
import { getStatus, syncNow, turnOff, turnOn, watchStatus } from '../sync'
import { say } from '../ui'

const go = () => syncNow(db, __APP_VERSION__)
export const useSyncRow = () => useLiveQuery(async () => ((await db.device.get('sync')) as SyncRow | undefined)?.value ?? null, [])

/** Syncs when Willow opens, comes back, goes online, after a change, and once a minute while it is on screen. */
export function useSync() {
  const on = !!useSyncRow()
  useEffect(() => {
    if (!on) return
    let soon = 0
    const later = () => { clearTimeout(soon); soon = window.setTimeout(() => void go(), 1500) }
    const now = () => { if (!document.hidden) void go() }
    const hide = () => { if (document.hidden) { clearTimeout(soon); void go() } else now() }
    const garden = (e: StorageEvent) => { if (e.key?.startsWith('willow-garden-')) later() }
    const tables = [db.items, db.tend, db.settings] as const, bump = function (this: { onsuccess?: unknown }) { later() }
    for (const t of tables) { t.hook('creating', bump); t.hook('updating', bump) }
    now(); const every = setInterval(now, 60_000)
    addEventListener('online', now); addEventListener('storage', garden); document.addEventListener('visibilitychange', hide)
    return () => {
      clearTimeout(soon); clearInterval(every); removeEventListener('online', now); removeEventListener('storage', garden); document.removeEventListener('visibilitychange', hide)
      for (const t of tables) { t.hook('creating').unsubscribe(bump); t.hook('updating').unsubscribe(bump) }
    }
  }, [on])
}
const ago = (t: number) => { const m = Math.floor((Date.now() - t) / 60_000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) }
export function SyncPart() {
  const row = useSyncRow(), status = useSyncExternalStore(watchStatus, getStatus), [sure, setSure] = useState(false)
  if (row === undefined) return null
  if (!row) return <SignIn />
  const bad = status.state === 'trouble' ? status.error : null
  if (bad?.why === 'signin') return <><p className="note" role="alert">Please sign in again. Your things are safe on this device.</p><SignIn known={{ email: row.account.email, connection: row.account }} /></>
  const text = bad ? { offline: 'No connection. Willow keeps working, and syncs when you are back online.', limit: "Today's free limit is used up. Syncing continues tomorrow, and nothing is lost.", refused: 'The database did not let this account in. Check that you used your own Willow email.', busy: 'Firebase is busy. Willow will try again in a minute.', other: bad.message }[bad.why] : null
  return <>
    <p role="status"><b>{status.state === 'working' ? 'Syncing…' : row.last ? `Synced ${ago(row.last)}` : 'Not synced yet'}</b></p>
    {text && <p className="note">{text}</p>}
    <p className="mut">Signed in as {row.account.email}.</p>
    <button className="btn main" disabled={status.state === 'working'} onClick={() => void go()}>Sync now</button>
    <button className="btn ghost" onClick={async () => { if (!sure) return setSure(true); await turnOff(db); setSure(false); say('Sync is off here. Your things are still on this device.') }}>{sure ? 'Yes, stop syncing here' : 'Stop syncing on this device'}</button>
  </>
}
function SignIn({ known }: { known?: { email: string; connection: { apiKey: string; projectId: string } } }) {
  const [paste, setPaste] = useState(''), [email, setEmail] = useState(known?.email ?? ''), [pass, setPass] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false)
  const start = async (e: React.FormEvent) => {
    e.preventDefault(); if (busy) return
    const c = known?.connection ?? readConnection(paste)
    if (!c) return setMsg('I could not find the connection settings in that text. Copy the whole part from Firebase, with both curly brackets.')
    setBusy(true); setMsg('Signing in…')
    try { await turnOn(db, await signIn({ apiKey: c.apiKey, projectId: c.projectId }, email.trim(), pass)); setPass(''); setMsg(''); void go(); say('Sync is on.') } catch (x) { setMsg((x as Error).message) }
    setBusy(false)
  }
  return <form className="stack" onSubmit={start}>
    {!known && <><p>Keeps your tasks, events, notes, ideas, links, expenses, garden and settings the same on all your devices, through your own private database.</p><p className="mut">Start with the device you use most. When you add another one, its tasks and notes are joined with yours, but its garden and settings are replaced.</p>
      <label>Connection settings from Firebase<textarea id="sync-paste" rows={3} autoComplete="off" autoCapitalize="off" spellCheck={false} required value={paste} onChange={(e) => setPaste(e.target.value)} /></label></>}
    <label>Email<input id="sync-email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
    <label>Willow database password<input id="sync-pass" type="password" autoComplete="current-password" required value={pass} onChange={(e) => setPass(e.target.value)} /></label>
    {msg && <p className="note" role="status">{msg}</p>}<button className="btn main" disabled={busy}>Turn on sync</button>
  </form>
}
