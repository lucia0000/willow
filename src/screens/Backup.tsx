import { useState } from 'react'
import { lockBackup, openBackup, readAll, restoreAll } from '../backup'
import { db } from '../db'
import { localDay } from '../domain/dates'
import { shareFile } from '../platform'
import { say } from '../ui'

export function BackupForm() {
  const [a, setA] = useState(''), [b, setB] = useState(''), [msg, setMsg] = useState(''), [file, setFile] = useState<File | null>(null)
  const make = async (e: React.FormEvent) => {
    e.preventDefault(); if (a !== b) return setMsg('The two passwords are different.')
    try { setMsg('Locking your backup…'); setFile(new File([await lockBackup(await readAll(db), a)], `willow-${localDay()}.willow`, { type: 'application/octet-stream' })); setMsg(''); setA(''); setB('') } catch (x) { setMsg((x as Error).message) }
  }
  if (file) return <div className="stack"><p>Your backup is ready. Save it to Files or send it to your Mac.</p><button className="btn main" onClick={async () => { try { if (await shareFile(file)) { await db.device.put({ key: 'lastBackupAt', value: Date.now() }); setFile(null); say('Backup saved.') } } catch { setMsg('It could not be saved. Try again.') } }}>Save the backup</button>{msg && <p className="note" role="alert">{msg}</p>}</div>
  return <form className="stack" onSubmit={make}><p className="mut">The file is locked with a password. If you forget it, nobody can open the backup.</p><label>Backup password<input id="bp1" type="password" autoComplete="new-password" minLength={8} required value={a} onChange={(e) => setA(e.target.value)} /></label><label>Again<input id="bp2" type="password" autoComplete="new-password" required value={b} onChange={(e) => setB(e.target.value)} /></label>{msg && <p className="note" role="alert">{msg}</p>}<button className="btn main">Make a backup</button></form>
}
export function RestoreForm({ onDone }: { onDone: () => void }) {
  const [file, setFile] = useState<File | null>(null), [pass, setPass] = useState(''), [msg, setMsg] = useState(''), [sure, setSure] = useState(false)
  const go = async (e: React.FormEvent) => {
    e.preventDefault(); if (!file) return setMsg('Choose your backup file first.')
    try {
      setMsg('Opening…'); const b = await openBackup(await file.text(), pass)
      if (!sure && (await db.items.count()) > 0) { setSure(true); return setMsg(`This backup has ${b.items.filter((i) => !i.deletedAt).length} things. It will replace everything in Willow now${(await db.device.get('sync')) ? ', on all your synced devices' : ''}. Press again to go ahead.`) }
      await restoreAll(db, b); say('Everything is back.'); onDone()
    } catch (x) { setSure(false); setMsg((x as Error).message) }
  }
  return <form className="stack" onSubmit={go}><label>Backup file<input id="rf" type="file" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setSure(false) }} /></label><label>Its password<input id="rp" type="password" autoComplete="off" value={pass} onChange={(e) => { setPass(e.target.value); setSure(false) }} /></label>{msg && <p className="note" role="status">{msg}</p>}<button className="btn main">{sure ? 'Replace everything' : 'Restore'}</button></form>
}
