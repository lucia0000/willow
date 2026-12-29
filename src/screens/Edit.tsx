import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { remove, restore, setDone, stamp } from '../actions'
import { db } from '../db'
import { inputClock, parseClock } from '../domain/dates'
import { AREA_NAMES, AREAS, KIND_NAMES, KINDS, type Item, type Repeat, type Size } from '../domain/items'
import { POINTS } from '../domain/tend'
import { Chips, Icon, say, Sheet } from '../ui'
import { earned } from './Habits'

export function Edit({ id, today, onClose }: { id: string; today: string; onClose: () => void }) {
  const saved = useLiveQuery(() => db.items.get(id), [id]), [i, setI] = useState<Item | null>(null), [error, setError] = useState(''), [step, setStep] = useState('')
  const [money, setMoney] = useState('')
  useEffect(() => { if (saved && !i) { setI(saved); setMoney(saved.cents === null ? '' : (saved.cents / 100).toFixed(2)) } }, [saved, i])
  if (!i) return null
  const set = (c: Partial<Item>) => { setI({ ...i, ...c }); setError('') }, plan = i.kind === 'task' || i.kind === 'event'
  const addStep = () => { if (step.trim()) { set({ subtasks: [...i.subtasks, { id: crypto.randomUUID(), title: step.trim(), done: false }] }); setStep('') } }
  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    const title = i.title.trim(); if (!title) return setError('It needs a name.')
    if (plan && i.start !== null && (i.end === null || i.end <= i.start)) return setError('The end must be after the start.')
    let cents = i.cents
    if (i.kind === 'expense') { const n = Number(money.replace(',', '.')); if (!money.trim() || !Number.isFinite(n) || n < 0) return setError('Check the amount.'); cents = Math.round(n * 100) }
    const day = plan && i.start !== null ? (i.day ?? today) : i.kind === 'event' ? (i.day ?? today) : i.day
    const steps = step.trim() ? [...i.subtasks, { id: crypto.randomUUID(), title: step.trim(), done: false }] : i.subtasks
    await db.items.put({ ...i, title, day, cents, currency: i.kind === 'expense' ? (i.currency ?? 'EUR') : null, start: plan ? i.start : null, end: plan ? i.end : null, repeat: plan && day ? i.repeat : null, topDay: i.kind === 'task' ? i.topDay : null, subtasks: steps, updatedAt: stamp(Math.max(i.updatedAt, saved?.updatedAt ?? 0)) })
    onClose(); say('Saved.', async () => saved && db.items.put({ ...saved, updatedAt: stamp((await db.items.get(id))?.updatedAt) }))
  }
  return (
    <Sheet title={KIND_NAMES[i.kind]} onClose={onClose}><form className="stack" onSubmit={save}>
      <label>Name<input id="title" value={i.title} onChange={(e) => set({ title: e.target.value })} /></label>
      <Chips label="Type" value={i.kind} options={KINDS.map((k) => [k, KIND_NAMES[k]] as const)} onPick={(kind) => set({ kind })} />
      {i.kind === 'expense' && <><label>Amount<input id="amount" inputMode="decimal" value={money} onChange={(e) => setMoney(e.target.value)} /></label><Chips label="Currency" value={i.currency ?? 'EUR'} options={[['EUR', 'Euros'], ['USD', 'Dollars']] as const} onPick={(currency) => set({ currency })} /></>}
      {(plan || i.kind === 'expense') && <label>Day<div className="row"><input id="day" type="date" value={i.day ?? ''} onChange={(e) => set({ day: e.target.value || null })} />{i.day && i.kind === 'task' && <button type="button" className="btn" onClick={() => set({ day: null, start: null, end: null })}>No date</button>}</div></label>}
      {plan && <>
        <div className="two"><label>From<input id="from" type="time" step={300} value={i.start === null ? '' : inputClock(i.start)} onChange={(e) => { const s = parseClock(e.target.value); set({ start: s, end: s === null ? null : Math.min(1440, s + (i.start !== null && i.end !== null ? i.end - i.start : 60)) }) }} /></label><label>To<input id="to" type="time" step={300} disabled={i.start === null} value={i.end === null ? '' : inputClock(i.end)} onChange={(e) => { const v = parseClock(e.target.value); set({ end: v === 0 ? 1440 : v }) }} /></label></div>
        <fieldset><legend>Part of life</legend><Chips label="Part of life" value={i.area} options={AREAS.map((a) => [a, AREA_NAMES[a]] as const)} onPick={(area) => set({ area })} /></fieldset>
        <fieldset><legend>Repeats</legend><Chips label="Repeats" value={i.repeat ?? 'no'} options={[['no', 'No'], ['daily', 'Every day'], ['weekdays', 'Weekdays'], ['weekly', 'Every week'], ['monthly', 'Every month']] as const} onPick={(r) => set({ repeat: r === 'no' ? null : (r as Repeat) })} />{i.repeat && i.kind === 'event' && <p className="mut">Repeating events will fill your calendar once Google Calendar is connected. For now only this one shows.</p>}</fieldset>
      </>}
      {plan && <label>Where<input id="place" value={i.place ?? ''} onChange={(e) => set({ place: e.target.value })} /></label>}
      {i.kind === 'task' && <>
        <fieldset><legend>Size</legend><Chips label="Size" value={i.size} options={[['small', 'Small'], ['medium', 'Medium'], ['big', 'Big']] as const} onPick={(size) => set({ size: size as Size })} /></fieldset>
        <fieldset><legend>Small steps</legend><div className="stack">{i.subtasks.map((s) => <div key={s.id} className="row"><button type="button" className="tick" role="checkbox" aria-checked={s.done} aria-label={s.title} onClick={() => set({ subtasks: i.subtasks.map((x) => (x.id === s.id ? { ...x, done: !x.done } : x)) })}>{s.done && <Icon name="check" size={16} />}</button><span className="grow">{s.title}</span><button type="button" className="icon" aria-label={`Remove ${s.title}`} onClick={() => set({ subtasks: i.subtasks.filter((x) => x.id !== s.id) })}><Icon name="x" size={18} /></button></div>)}
          <div className="row"><input id="step" aria-label="Next small step" placeholder="Next small step" value={step} onChange={(e) => setStep(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addStep() } }} /><button type="button" className="btn" onClick={addStep}>Add</button></div></div></fieldset>
        <label>Waiting on someone?<input id="waiting" placeholder="Who" value={i.waitingOn} onChange={(e) => set({ waitingOn: e.target.value })} /></label></>}
      <label>Notes<textarea id="notes" rows={3} value={i.notes} onChange={(e) => set({ notes: e.target.value })} /></label>
      {i.url && /^https?:/i.test(i.url) && <a className="btn ghost" href={i.url} target="_blank" rel="noreferrer">Open the link</a>}
      {error && <p className="note" role="alert">{error}</p>}
      <button className="btn main">Save</button>
      <div className="two">{i.kind === 'task' && <button type="button" className="btn ghost" onClick={async () => { await setDone(db, id, !saved!.done); onClose(); if (!saved!.done) say(earned(POINTS[saved!.size]), () => setDone(db, id, false)) }}>{saved?.done ? 'Not done' : 'Mark done'}</button>}<button type="button" className="btn ghost" onClick={async () => { await remove(db, id); onClose(); say('Deleted.', () => restore(db, id)) }}>Delete</button></div>
    </form></Sheet>
  )
}
