import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { db } from '../db'
import { isMarked, NIGHT, eveningDay, POINTS, weekCount, type Habit, type Routine, type Step, type Tend } from '../domain/tend'
import type { Size } from '../domain/items'
import { freshStart, saveTend, setMark } from '../tending'
import { Chips, Icon, say, Sheet, type IconName } from '../ui'

const LOOK: Record<string, [IconName, string]> = { 'routine-morning': ['sun', 'a-read'], 'routine-study': ['study', 'a-study'], [NIGHT]: ['sleep', 'a-sleep'] }
const SIZES = (['small', 'medium', 'big'] as Size[]).map((s) => [s, `${s.charAt(0).toUpperCase()}${s.slice(1)}, ${POINTS[s]}`] as const)
const live = <T extends Tend['type']>(all: Tend[], type: T) => (all.filter((t) => t.type === type && !t.deletedAt) as Extract<Tend, { type: T }>[])
export const habitsOf = (all: Tend[]) => live(all, 'habit').sort((a, b) => a.order - b.order)
export const earned = (n: number) => `Done. ${n} points for your garden.`
const mark = async (t: Habit | Routine, day: string, on: boolean) => { await setMark(db, t, day, on); if (on) say(earned(POINTS[t.size]), () => setMark(db, t, day, false)) }

export function HabitRow({ habit: h, all, day, onOpen }: { habit: Habit; all: Tend[]; day: string; onOpen?: () => void }) {
  const on = isMarked(all, h.id, day), n = weekCount(all, h.id, day), text = <><b>{h.title}</b><span className="mut">{n} of {h.times} this week</span></>
  return <div className="row"><button className="tick" role="checkbox" aria-checked={on} aria-label={`Done: ${h.title}`} onClick={() => void mark(h, day, !on)}>{on && <Icon name="check" size={16} />}</button>
    {onOpen ? <button className="open" onClick={onOpen}>{text}</button> : <span className="grow">{text}</span>}
    <span className="dots" aria-hidden="true">{Array.from({ length: h.times }, (_, k) => <i key={k} className={k < n ? 'on' : ''} />)}</span></div>
}
type Open = { habit: Habit | null } | { edit: Routine } | { play: Routine; day: string } | 'fresh' | null

/** Routines and habits on Today. */
export function Tending({ all, today, now }: { all: Tend[]; today: string; now: number }) {
  const [open, setOpen] = useState<Open>(null), routines = live(all, 'routine').sort((a, b) => a.order - b.order), habits = habitsOf(all)
  const dayOf = (r: Routine) => (r.id === NIGHT ? eveningDay(today, now) : today)
  useEffect(() => { // carry on with a routine that was running when Willow closed or locked
    const p = readPlay(); if (!p) return
    const r = routines.find((x) => x.id === p.id); if (r && p.day === dayOf(r) && p.step < r.steps.length) setOpen({ play: r, day: p.day }); else localStorage.removeItem(PLAY)
  }, []) // eslint-disable-line
  const close = () => setOpen(null)
  return <>
    {routines.length > 0 && <div className="stack"><h2>Routines</h2><div className="glass rows">{routines.map((r) => {
      const day = dayOf(r), done = isMarked(all, r.id, day), [icon, area] = LOOK[r.id] ?? ['list', 'a-other'], min = r.steps.reduce((n, s) => n + (s.min ?? 0), 0)
      return <div key={r.id} className="row"><span className={`chip ${area}`}><Icon name={icon} size={20} /></span><button className="open" aria-label={`Change ${r.title}`} onClick={() => setOpen({ edit: r })}><b>{r.title}</b><span className="mut">{done ? 'Done today' : `${r.steps.length} ${r.steps.length === 1 ? 'step' : 'steps'}${min ? `, ${min} min` : ''}`}</span></button>
        {done ? <button className="icon" role="checkbox" aria-checked aria-label={`${r.title} is done`} onClick={async () => { await setMark(db, r, day, false); say(`${r.title} is not done.`, () => setMark(db, r, day, true)) }}><Icon name="check" /></button> : <button className="btn" aria-label={`Start ${r.title}`} disabled={!r.steps.length} onClick={() => setOpen({ play: r, day })}>Start</button>}</div>
    })}</div></div>}
    <div className="stack"><div className="top"><h2>Habits this week</h2><button className="btn" onClick={() => setOpen({ habit: null })}><Icon name="plus" size={18} />Add</button></div>
      {habits.length > 0 ? <div className="glass rows">{habits.map((h) => <HabitRow key={h.id} habit={h} all={all} day={today} onOpen={() => setOpen({ habit: h })} />)}</div> : <p className="mut">Add something you would like to do more often.</p>}
      <button className="btn ghost" onClick={() => setOpen('fresh')}>Fresh start for this week</button></div>
    {open === 'fresh' ? <FreshStart today={today} onClose={close} /> : open && 'habit' in open ? <HabitSheet habit={open.habit} next={Math.max(0, ...habits.map((h) => h.order)) + 1} onClose={close} /> : open && 'edit' in open ? <RoutineEdit routine={open.edit} onClose={close} /> : open && <Player routine={open.play} day={open.day} onClose={close} />}
  </>
}

function HabitSheet({ habit, next, onClose }: { habit: Habit | null; next: number; onClose: () => void }) {
  const [title, setTitle] = useState(habit?.title ?? ''), [times, setTimes] = useState(habit?.times ?? 3), [size, setSize] = useState<Size>(habit?.size ?? 'small'), [error, setError] = useState('')
  return <Sheet title={habit ? 'Change habit' : 'New habit'} onClose={onClose}><form className="stack" onSubmit={async (e) => {
    e.preventDefault(); if (!title.trim()) return setError('It needs a name.')
    await saveTend(db, { ...(habit ?? { type: 'habit', id: `habit-${crypto.randomUUID()}`, order: next, updatedAt: 0, deletedAt: null }), title: title.trim(), times, size }); onClose(); say('Saved.', habit ? () => saveTend(db, habit) : undefined)
  }}>
    <label>What do you want to do?<input id="habit" value={title} onChange={(e) => { setTitle(e.target.value); setError('') }} /></label>
    <fieldset><legend>How many times a week?</legend><div className="glass top"><button type="button" className="btn" aria-label="Fewer times" disabled={times <= 1} onClick={() => setTimes(times - 1)}>−</button><span className="title" aria-live="polite">{times} {times === 1 ? 'time' : 'times'}</span><button type="button" className="btn" aria-label="More times" disabled={times >= 7} onClick={() => setTimes(times + 1)}>+</button></div></fieldset>
    <fieldset><legend>Points each time</legend><Chips label="Points each time" value={size} options={SIZES} onPick={setSize} /></fieldset>
    <p className="mut">Any days count. If you miss one, nothing happens.</p>{error && <p className="note" role="alert">{error}</p>}
    <button className="btn main">Save habit</button>
    {habit && <><button type="button" className="btn ghost" onClick={async () => { await saveTend(db, { ...habit, deletedAt: Date.now() }); onClose(); say('Deleted. Its points stay.', () => saveTend(db, habit)) }}>Delete</button></>}
  </form></Sheet>
}

function RoutineEdit({ routine, onClose }: { routine: Routine; onClose: () => void }) {
  const [steps, setSteps] = useState(routine.steps), [size, setSize] = useState(routine.size), [open, setOpen] = useState<string | null>(null), [error, setError] = useState('')
  const [drag, setDrag] = useState<{ from: number; to: number; y0: number; dy: number; h: number } | null>(null), box = useRef<HTMLDivElement>(null)
  const change = (id: string, c: Partial<Step>) => { setSteps(steps.map((s) => (s.id === id ? { ...s, ...c } : s))); setError('') }
  const move = (from: number, to: number) => { if (to < 0 || to >= steps.length || from === to) return; const l = [...steps]; l.splice(to, 0, ...l.splice(from, 1)); setSteps(l) }
  const shift = (n: number) => !drag ? undefined : { transform: `translateY(${n === drag.from ? drag.dy : drag.from < n && n <= drag.to ? -drag.h : drag.to <= n && n < drag.from ? drag.h : 0}px)`, position: 'relative' as const, zIndex: n === drag.from ? 2 : 1 }
  return <Sheet title={`Edit ${routine.title.toLowerCase()}`} onClose={onClose}><form className="stack" onSubmit={async (e) => {
    e.preventDefault(); const kept = steps.map((s) => ({ ...s, title: s.title.trim() })).filter((s) => s.title); if (!kept.length) return setError('Keep at least one step.')
    await saveTend(db, { ...routine, steps: kept, size }); onClose(); say('Saved.', () => saveTend(db, routine))
  }}>
    <div className="glass rows" ref={box}>{steps.map((s, n) => <div key={s.id} style={shift(n)}>
      <div className="row"><button type="button" className="icon grip" aria-label={`Move ${s.title || 'step'}. Use the up and down arrow keys.`} onKeyDown={(e) => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); move(n, n + (e.key === 'ArrowUp' ? -1 : 1)) } }}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); flushSync(() => setOpen(null)); setDrag({ from: n, to: n, y0: e.clientY, dy: 0, h: box.current!.children[n]!.getBoundingClientRect().height }) }}
        onPointerMove={(e) => { if (drag) { const dy = e.clientY - drag.y0; setDrag({ ...drag, dy, to: Math.max(0, Math.min(steps.length - 1, drag.from + Math.round(dy / drag.h))) }) } }}
        onPointerUp={() => { if (drag) move(drag.from, drag.to); setDrag(null) }} onPointerCancel={() => setDrag(null)}><Icon name="drag" size={20} /></button>
        <span className="grow"><b>{s.title || 'New step'}</b><span className="mut">{s.min ? `${s.min} min` : 'No timer'}</span></span><button type="button" className="icon" aria-label={`Change ${s.title || 'new step'}`} aria-expanded={open === s.id} onClick={() => setOpen(open === s.id ? null : s.id)}><Icon name="dots" /></button></div>
      {open === s.id && <div className="stack step"><label>Step<input id={`st-${s.id}`} autoFocus={!s.title} value={s.title} onChange={(e) => change(s.id, { title: e.target.value })} /></label><label>Minutes, or empty for no timer<input id={`sm-${s.id}`} inputMode="numeric" value={s.min ?? ''} onChange={(e) => { const v = Number(e.target.value.replace(/\D/g, '').slice(0, 3)); change(s.id, { min: v || null }) }} /></label><button type="button" className="btn ghost" onClick={() => setSteps(steps.filter((x) => x.id !== s.id))}>Remove this step</button></div>}
    </div>)}</div>
    <button type="button" className="btn" onClick={() => { const id = crypto.randomUUID(); setSteps([...steps, { id, title: '', min: null }]); setOpen(id) }}><Icon name="plus" size={18} />Add a step</button>
    <fieldset><legend>Points for finishing it</legend><Chips label="Points for finishing it" value={size} options={SIZES} onPick={setSize} /></fieldset>
    {error && <p className="note" role="alert">{error}</p>}<button className="btn main">Save</button>
  </form></Sheet>
}

const PLAY = 'willow-routine'
/** Kept on this device while a routine runs. `end` is when the timer finishes; `left` is what remains when it is paused. */
interface Play { id: string; day: string; step: number; did: number; end: number | null; left: number | null }
const readPlay = (): Play | null => { try { const p = JSON.parse(localStorage.getItem(PLAY) ?? 'null'); return p && typeof p.id === 'string' && Number.isInteger(p.step) ? p : null } catch { return null } }
const timer = (s?: Step) => ({ end: s?.min ? Date.now() + s.min * 60_000 : null, left: null })
function Player({ routine: r, day, onClose }: { routine: Routine; day: string; onClose: () => void }) {
  const [p, setP] = useState<Play>(() => { const old = readPlay(); return old?.id === r.id && old.day === day && old.step < r.steps.length ? old : { id: r.id, day, step: 0, did: 0, ...timer(r.steps[0]) } }), [now, setNow] = useState(Date.now)
  useEffect(() => { localStorage.setItem(PLAY, JSON.stringify(p)) }, [p])
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t) }, [])
  const s = r.steps[p.step]!, after = r.steps[p.step + 1], ms = p.left ?? (p.end === null ? null : Math.max(0, p.end - Math.max(now, Date.now() - 250))), sec = ms === null ? 0 : Math.ceil(ms / 1000)
  const leave = () => { localStorage.removeItem(PLAY); onClose() }
  const next = async (did: boolean) => {
    const n = p.did + (did ? 1 : 0); if (after) return setP({ ...p, step: p.step + 1, did: n, ...timer(after) })
    if (n) await mark(r, day, true); else say('Nothing ticked this time. That is fine.'); leave()
  }
  return <Sheet title={r.title} onClose={leave}>
    <p className="mut">Step {p.step + 1} of {r.steps.length}</p><div className="meter"><i style={{ width: `${(p.step / r.steps.length) * 100}%` }} /></div>
    <div className="glass center stack play"><p className="title" aria-live="polite">{s.title}</p>
      {ms !== null && <><p className="num" role="timer">{Math.floor(sec / 60)}:{String(sec % 60).padStart(2, '0')}</p><p className="mut">{ms === 0 ? 'Time is up. Take longer if you need.' : `of ${s.min} ${s.min === 1 ? 'minute' : 'minutes'}`}</p>
        <div className="two"><button className="btn" disabled={ms === 0} onClick={() => setP(p.left === null ? { ...p, left: ms, end: null } : { ...p, left: null, end: Date.now() + p.left })}>{p.left === null ? 'Pause' : 'Go on'}</button><button className="btn" onClick={() => setP(p.left === null ? { ...p, end: Math.max(Date.now(), p.end!) + 60_000 } : { ...p, left: p.left + 60_000 })}>Add 1 min</button></div></>}</div>
    <button className="btn main" onClick={() => void next(true)}><Icon name="check" size={18} />{after ? 'Done, next step' : 'Done, finish'}</button><button className="btn ghost" onClick={() => void next(false)}>Skip this step</button>
    {after && <p className="mut center">Next: {after.title}{after.min ? `, ${after.min} min` : ''}</p>}
  </Sheet>
}

function FreshStart({ today, onClose }: { today: string; onClose: () => void }) {
  return <Sheet title="Fresh start" onClose={onClose}><div className="glass stack"><p className="title">Begin again from today?</p><p>Your habit circles for this week start again from today.</p><p>Unfinished tasks from before move to "No date yet", so today is clear. Repeating ones wait for their next day.</p><p>Your points and your garden stay as they are.</p></div>
    <button className="btn main" onClick={async () => { const undo = await freshStart(db, today); onClose(); say('A fresh start. Today is clear.', undo) }}>Start fresh</button><button className="btn ghost" onClick={onClose}>Not now</button></Sheet>
}
