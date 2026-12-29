import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { remove, restore, setTop, update } from '../actions'
import { db } from '../db'
import { addDays, friendlyDay, toDate } from '../domain/dates'
import type { Item } from '../domain/items'
import { CLOSING, entries, total, type Tend } from '../domain/tend'
import { setMark, skipTo } from '../tending'
import { Chips, Icon, say, Sheet } from '../ui'
import { habitsOf, HabitRow } from './Habits'
import { Tick } from './Today'

const NAMES = ['what you did', 'loose ends', "tomorrow's top 3"], PLACES = ['Home', 'Library', 'Hospital']
/** The evening closing. Mood, a line about today, the question and the photo join once private things are encrypted on the device. */
export function Closing({ items, all, day, today, name, onAdd, onClose }: { items: Item[]; all: Tend[]; day: string; today: string; name: string; onAdd: (day: string) => void; onClose: () => void }) {
  const [step, setStep] = useState(0), next = addDays(day, 1), tasks = items.filter((i) => i.kind === 'task')
  const [shown] = useState(() => new Set(tasks.filter((i) => i.day === day || (!i.done && i.day !== null && i.day < day)).map((i) => i.id)))
  const loose = tasks.filter((i) => !i.done && i.day !== null && i.day <= day).sort((a, b) => a.day!.localeCompare(b.day!) || a.createdAt - b.createdAt), [count, setCount] = useState(0)
  const go = () => { if (step === 0) setCount(loose.length); if (step === 2) void setMark(db, { id: CLOSING, size: null }, day, true); setStep(step + 1); document.querySelector('.sheet-in')?.scrollTo(0, 0) }
  useEffect(() => { if (step === 1 && !loose.length) go() }, [step, loose.length]) // eslint-disable-line
  if (step > 2) return <Goodnight day={day} all={all} name={name} onClose={onClose} />
  const forNext = tasks.filter((i) => (!i.done && (i.day === next || i.day === null)) || i.topDay === next).sort((a, b) => Number(b.day === next) - Number(a.day === next) || a.createdAt - b.createdAt)
  const did = tasks.filter((i) => shown.has(i.id)), habits = habitsOf(all), nextName = friendlyDay(next, today).toLowerCase()
  return <Sheet title="Evening closing" onClose={onClose}>
    <p className="mut">Step {step + 1} of 3, {NAMES[step]}</p><div className="meter"><i style={{ width: `${(step / 3) * 100}%` }} /></div>
    {step === 0 && <>{did.length > 0 && <div className="stack"><h2>Tasks</h2><div className="glass rows">{did.map((i) => <div key={i.id} className={`row${i.done ? ' done' : ''}`}><Tick item={i} /><b className="grow">{i.title}</b></div>)}</div></div>}
      {habits.length > 0 && <div className="stack"><h2>Habits</h2><div className="glass rows">{habits.map((h) => <HabitRow key={h.id} habit={h} all={all} day={day} />)}</div></div>}
      {!did.length && !habits.length && <p>Nothing was planned. Rest counts too.</p>}<button className="btn main" onClick={go}>Next</button></>}
    {step === 1 && loose[0] && <><Loose key={loose[0].id} item={loose[0]} day={day} today={today} at={Math.max(1, count - loose.length + 1)} of={Math.max(count, loose.length)} /><button className="btn ghost" onClick={go}>Skip this step</button></>}
    {step === 2 && <><p className="title">What matters most {nextName === 'today' || nextName === 'tomorrow' ? nextName : `on ${friendlyDay(next, today)}`}?</p>
      {forNext.length > 0 ? <div className="glass rows">{forNext.map((i) => { const on = i.topDay === next; return <button key={i.id} type="button" className="row pick" aria-pressed={on} onClick={async () => { if (!(await setTop(db, i.id, next, !on))) say('You already have three. Take one off first.') }}><span className={`star${on ? ' on' : ''}`}><Icon name="star" fill={on} /></span><span className="grow"><b>{i.title}</b>{!i.day && <span className="mut">No date yet</span>}</span></button> })}</div> : <p className="mut">No tasks to choose from yet.</p>}
      <button className="btn" onClick={() => onAdd(next)}><Icon name="plus" size={18} />Add a task</button><button className="btn main" onClick={go}>{forNext.some((i) => i.topDay === next) ? 'Finish' : 'Skip and finish'}</button></>}
  </Sheet>
}

function Loose({ item: i, day, today, at, of }: { item: Item; day: string; today: string; at: number; of: number }) {
  const one = addDays(day, 1), two = addDays(day, 2), weekday = toDate(two).toLocaleDateString('en-GB', { weekday: 'long' })
  const [when, setWhen] = useState<string>(one), [own, setOwn] = useState(''), [place, setPlace] = useState(i.place ?? ''), [other, setOther] = useState(!!i.place && !PLACES.includes(i.place)), [small, setSmall] = useState(false), [title, setTitle] = useState(i.title), [error, setError] = useState('')
  const undo = () => update(db, i.id, { day: i.day, start: i.start, end: i.end, place: i.place, title: i.title, size: i.size })
  const save = async () => {
    const to = when === 'pick' ? own : when; if (!to) return setError('Choose a day.'); if (to <= day) return setError('Choose a later day.'); if (!title.trim()) return setError('It needs a name.')
    await update(db, i.id, { day: to, start: null, end: null, place: place.trim(), title: title.trim(), ...(small ? { size: 'small' } : {}) }); say(`Moved to ${friendlyDay(to, today).replace(/^(Today|Tomorrow)$/, (x) => x.toLowerCase())}.`, undo)
  }
  const drop = async () => { if (i.repeat) { await update(db, i.id, { day: skipTo(i, one) }); say('Skipped this time.', undo) } else { await remove(db, i.id); say('Let go.', () => restore(db, i.id)) } }
  return <><div className="glass stack"><p className="mut">{at} of {of} left over</p>
    {small ? <label>What is the smallest next step?<input id="smaller" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} /></label> : <p className="title">{i.title}</p>}
    <fieldset><legend>When will you do it?</legend><Chips label="When" value={when} options={[[one, one === today ? 'Today' : 'Tomorrow'], [two, two === addDays(today, 1) ? 'Tomorrow' : weekday], ['pick', 'Pick a day']] as const} onPick={(v) => { setWhen(v); setError('') }} />{when === 'pick' && <input id="loose-day" type="date" aria-label="Day" min={one} value={own} onChange={(e) => setOwn(e.target.value)} />}</fieldset>
    <fieldset><legend>Where?</legend><Chips label="Where" value={other ? 'other' : place} options={[...PLACES.map((p) => [p, p] as const), ['other', 'Somewhere else'] as const]} onPick={(p) => { if (p === 'other') { setOther(true); setPlace('') } else { setOther(false); setPlace(place === p ? '' : p) } }} />{other && <input id="loose-place" aria-label="Where" value={place} onChange={(e) => setPlace(e.target.value)} />}</fieldset>
    {error && <p className="note" role="alert">{error}</p>}<button className="btn main" onClick={() => void save()}>Save and go on</button></div>
    <div className="two">{!small && <button className="btn" onClick={() => setSmall(true)}>Make it smaller</button>}<button className="btn" onClick={() => void drop()}>{i.repeat ? 'Skip it this time' : 'Let it go'}</button></div></>
}
function Goodnight({ day, all, name, onClose }: { day: string; all: Tend[]; name: string; onClose: () => void }) {
  const items = useLiveQuery(() => db.items.filter((i) => i.done || !!i.undone).toArray(), []); if (!items) return null
  const n = total(entries(items, all).filter((e) => e.day === day && e.points > 0))
  return <Sheet title="All closed" onClose={onClose}><div className="glass stack center play"><p className="title">Good night{name ? `, ${name}` : ''}</p><p>{n ? `You earned ${n} points today.` : 'Rest well. Tomorrow is a new day.'}</p></div><button className="btn main" onClick={onClose}>Done</button></Sheet>
}
