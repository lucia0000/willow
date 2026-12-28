import { useEffect, useState } from 'react'
import { db, DEFAULTS, type Settings } from '../db'
import { inputClock, parseClock } from '../domain/dates'
import { hashPasscode, isValidPasscode, tryUnlock } from '../passcode'
import { Dots } from '../ui'
import { RestoreForm } from './Backup'

export function Setup({ settings, onDone }: { settings: Settings | null; onDone: () => void }) {
  const [name, setName] = useState(settings?.name ?? ''), [bed, setBed] = useState(inputClock(settings?.bed ?? DEFAULTS.bed)), [wake, setWake] = useState(inputClock(settings?.wake ?? DEFAULTS.wake))
  const [code, setCode] = useState(''), [again, setAgain] = useState(''), [error, setError] = useState(''), [restore, setRestore] = useState(false)
  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    const b = parseClock(bed), w = parseClock(wake)
    if (!isValidPasscode(code)) return setError('Use 4 to 6 digits for the passcode.')
    if (code !== again) return setError('The two passcodes are different.')
    if (b === null || w === null || b === w) return setError('Check your sleep times.')
    const passcode = await hashPasscode(code)
    await db.transaction('rw', [db.settings, db.device], async () => {
      await db.settings.put({ ...DEFAULTS, ...settings, name: name.trim(), bed: b, wake: w }); await db.device.put({ key: 'passcode', value: passcode })
    })
    void navigator.storage?.persist?.(); onDone()
  }
  if (restore) return <main className="gate"><h1>Bring back a backup</h1><RestoreForm onDone={() => setRestore(false)} /><button className="btn" onClick={() => setRestore(false)}>Back</button></main>
  return (
    <main className="gate"><form onSubmit={save}>
      <div className="blue-card"><Dots /><h1>Willow</h1><p>Your whole life in one calm place. Everything you type stays on this device.</p></div>
      <label>What should I call you?<input id="name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="given-name" /></label>
      <div className="two"><label>Usual bedtime<input id="bed" type="time" required value={bed} onChange={(e) => setBed(e.target.value)} /></label><label>Wake up<input id="wake" type="time" required value={wake} onChange={(e) => setWake(e.target.value)} /></label></div>
      <div className="two"><label>Passcode<input id="code" type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} /></label><label>Again<input id="again" type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={again} onChange={(e) => setAgain(e.target.value)} /></label></div>
      <p className="mut">4 to 6 digits. It can't be recovered, so choose one you'll remember.</p>
      {error && <p className="note" role="alert">{error}</p>}
      <button className="btn blue">Start</button>{!settings && <button type="button" className="btn" onClick={() => setRestore(true)}>I have a backup</button>}
    </form></main>
  )
}
export function Lock({ onOpen }: { onOpen: () => void }) {
  const [code, setCode] = useState(''), [message, setMessage] = useState(''), [wait, setWait] = useState(0), [now, setNow] = useState(Date.now), [busy, setBusy] = useState(false)
  useEffect(() => { if (wait <= Date.now()) return; const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t) }, [wait])
  const left = Math.max(0, Math.ceil((wait - now) / 1000))
  const go = async (e: React.FormEvent) => {
    e.preventDefault(); if (busy || left) return
    setBusy(true); const r = await tryUnlock(db, code); setBusy(false); setCode('')
    if (r.ok) onOpen(); else { setNow(Date.now()); setWait(r.waitUntil); setMessage('Not that one. Try again.') }
  }
  return (
    <main className="gate"><form onSubmit={go}><div className="blue-card"><Dots /><h1>Willow</h1><p>Locked. Your things are safe.</p></div>
      <label>Passcode<input id="unlock" type="password" inputMode="numeric" autoComplete="current-password" maxLength={6} autoFocus value={code} onChange={(e) => setCode(e.target.value)} /></label>
      {(left > 0 || message) && <p className="note" role="alert">{left ? `Wait ${left} seconds, then try again.` : message}</p>}<button className="btn blue" disabled={busy || left > 0}>Open</button></form></main>
  )
}
