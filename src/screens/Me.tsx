import { useLiveQuery } from 'dexie-react-hooks'
import { useState, type ReactNode } from 'react'
import { db, type Settings } from '../db'
import { inputClock, parseClock } from '../domain/dates'
import { AREA_NAMES, type Area } from '../domain/items'
import { stamp } from '../actions'
import { hashPasscode, isValidPasscode, tryUnlock } from '../passcode'
import { isNight, setNight } from '../theme'
import { Chips, say } from '../ui'
import { findCity } from '../weather'
import { BackupForm, RestoreForm } from './Backup'
import { SyncPart, useSyncRow } from './Sync'

const Part = ({ title, children }: { title: string; children: ReactNode }) => <details className="card part"><summary>{title}</summary><div className="stack">{children}</div></details>
export function Me({ settings: s, head, onLock }: { settings: Settings; head: ReactNode; onLock: () => void }) {
  const [night, setN] = useState(isNight), last = useLiveQuery(async () => { const r = await db.device.get('lastBackupAt'); return r?.key === 'lastBackupAt' ? r.value : null }, [])
  const sync = useSyncRow(), set = async (c: Partial<Settings>) => { if (Object.entries(c).some(([k, v]) => JSON.stringify(v) !== JSON.stringify(s[k as keyof Settings]))) await db.settings.put({ ...s, ...c, updatedAt: stamp(s.updatedAt) }) }, days = last ? Math.floor((Date.now() - last) / 86_400_000) : null
  const time = (k: 'bed' | 'wake') => (e: React.ChangeEvent<HTMLInputElement>) => { const v = parseClock(e.target.value); if (v !== null && v !== s[k === 'bed' ? 'wake' : 'bed']) void set({ [k]: v }) }
  return (
    <><header><div className="top"><p className="mut">Just for you</p>{head}</div><h1>Me</h1></header>
      <div className={`card stack${last === undefined || (days !== null && days < 7) ? '' : ' needs'}`}><p><b>{last === undefined ? 'Backup' : days === null ? "You haven't made a backup yet" : days === 0 ? 'Backed up today' : `Last backup ${days} ${days === 1 ? 'day' : 'days'} ago`}</b></p><p>{sync ? 'Your things also sync to your private database. A backup still helps if something is deleted by mistake, because deleting reaches every device.' : 'For now, everything lives only on this device. Deleting Willow from it deletes your things too.'}</p></div>
      <Part title="Sync between devices"><SyncPart /></Part>
      <Part title="Make a backup"><BackupForm /></Part>
      <Part title="Your day"><label>Name<input id="s-name" key={s.name} defaultValue={s.name} onBlur={(e) => void set({ name: e.target.value.trim() })} /></label><div className="two"><label>Bedtime<input id="s-bed" key={`b${s.bed}`} type="time" defaultValue={inputClock(s.bed)} onBlur={time('bed')} /></label><label>Wake up<input id="s-wake" key={`w${s.wake}`} type="time" defaultValue={inputClock(s.wake)} onBlur={time('wake')} /></label></div><fieldset><legend>A full day is</legend><Chips label="A full day is" value={String(s.capacity / 60)} options={['6', '7', '8', '9', '10'].map((h) => [h, `${h} h`] as const)} onPick={(h) => void set({ capacity: Number(h) * 60 })} /></fieldset></Part>
      <Part title="Weather"><City s={s} set={set} /></Part>
      <Part title="Take with you"><p className="mut">What should Willow remind you to take on days with each of these?</p>{(['class', 'gym', 'study'] as Area[]).map((a) => <label key={a}>{AREA_NAMES[a]}<input id={`take-${a}`} key={s.take[a] ?? ''} defaultValue={s.take[a] ?? ''} placeholder={{ class: 'white coat, charger', gym: 'gym bag' }[a as 'class'] ?? 'notes, water'} onBlur={(e) => void set({ take: { ...s.take, [a]: e.target.value.trim() } })} /></label>)}</Part>
      <Part title="News email"><p className="mut">Shows a button on Today that opens your daily news.</p><Chips label="Mail app" value={s.news?.app ?? 'none'} options={[['none', 'Off'], ['gmail', 'Gmail'], ['mail', 'Apple Mail']] as const} onPick={(a) => void set({ news: a === 'none' ? null : { app: a as 'gmail' | 'mail', from: s.news?.from ?? '' } })} />{s.news?.app === 'gmail' && <label>Who sends it?<input id="news-from" key={s.news.from} defaultValue={s.news.from} onBlur={(e) => void set({ news: { app: 'gmail', from: e.target.value.trim() } })} /></label>}</Part>
      <Part title="Look"><Chips label="Mode" value={night ? 'night' : 'day'} options={[['day', 'Day'], ['night', 'Night']] as const} onPick={(v) => { setNight(v === 'night'); setN(v === 'night') }} /><fieldset><legend>Show in the bar</legend><div className="chips">{(['week', 'garden', 'shelf'] as const).map((t) => <button key={t} aria-pressed={!s.hidden.includes(t)} onClick={() => void set({ hidden: s.hidden.includes(t) ? s.hidden.filter((x) => x !== t) : [...s.hidden, t] })}>{t.charAt(0).toUpperCase() + t.slice(1)}</button>)}</div></fieldset></Part>
      <Part title="Passcode"><Passcode /></Part>
      <Part title="Bring back a backup"><RestoreForm onDone={() => {}} /></Part>
      <button className="btn ghost" onClick={onLock}>Lock now</button><p className="mut center">Willow {__APP_VERSION__}</p></>
  )
}
function City({ s, set }: { s: Settings; set: (c: Partial<Settings>) => unknown }) {
  const [q, setQ] = useState(''), [found, setFound] = useState<NonNullable<Settings['city']>[]>([]), [msg, setMsg] = useState('')
  return <form className="stack" onSubmit={async (e) => { e.preventDefault(); if (!q.trim()) return; setMsg('Looking…'); try { const r = await findCity(q.trim()); setFound(r); setMsg(r.length ? '' : 'I could not find that city.') } catch { setMsg('No connection. Try again later.') } }}><p className="mut">{s.city ? `Now: ${s.city.name}. ` : ''}Only the city is sent to Open-Meteo, a free weather service.</p><div className="row"><input id="city" aria-label="City" placeholder="City" value={q} onChange={(e) => setQ(e.target.value)} /><button className="btn">Find</button></div>{msg && <p className="note" role="status">{msg}</p>}{found.map((c) => <button key={`${c.lat}${c.lon}`} type="button" className="btn ghost" onClick={() => { void set({ city: c }); setFound([]); setQ(''); say('Weather is set.') }}>{c.name}</button>)}</form>
}
function Passcode() {
  const [old, setOld] = useState(''), [a, setA] = useState(''), [msg, setMsg] = useState('')
  return <form className="stack" onSubmit={async (e) => { e.preventDefault(); if (!isValidPasscode(a)) return setMsg('Use 4 to 6 digits.'); const r = await tryUnlock(db, old); if (!r.ok) return setMsg(r.waitUntil ? 'Too many tries. Wait 30 seconds.' : 'The old passcode is not right.'); await db.device.put({ key: 'passcode', value: await hashPasscode(a) }); setOld(''); setA(''); setMsg(''); say('Passcode changed.') }}><div className="two"><label>Old<input id="p-old" type="password" inputMode="numeric" autoComplete="current-password" maxLength={6} value={old} onChange={(e) => setOld(e.target.value)} /></label><label>New<input id="p-new" type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={a} onChange={(e) => setA(e.target.value)} /></label></div><p className="mut">The passcode keeps other people out of the app. It does not encrypt what is stored on the device; your device's own passcode protects that.</p>{msg && <p className="note" role="alert">{msg}</p>}<button className="btn main">Change</button></form>
}
