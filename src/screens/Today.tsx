import { useEffect, useState, type ReactNode } from 'react'
import { remove, restore, setDone, setTop, update } from '../actions'
import { db, type Settings } from '../db'
import { addDays, clock, daysBetween, friendlyDay, length, longDay, minutesNow } from '../domain/dates'
import { CLOSING, eveningDay, isMarked, POINTS, type Tend } from '../domain/tend'
import { AREA_NAMES, AREAS, byTime, isBirthday, isExam, type Item } from '../domain/items'
import { Icon, say, type IconName } from '../ui'
import { sky, useWeather } from '../weather'
import type { Preset } from './Capture'
import { Circle } from './Circle'
import { Closing } from './Closing'
import { earned, Tending } from './Habits'

interface Props { items: Item[]; tend: Tend[]; settings: Settings; day: string; today: string; head: ReactNode; onDay: (d: string) => void; onAdd: (p: Preset) => void; onEdit: (i: Item) => void }
export const tick = async (i: Item) => { await setDone(db, i.id, !i.done); if (!i.done) say(earned(POINTS[i.size]), () => setDone(db, i.id, false)) }
export const Tick = ({ item }: { item: Item }) => <button className="tick" role="checkbox" aria-checked={item.done} aria-label={`Done: ${item.title}`} onClick={() => void tick(item)}>{item.done && <Icon name="check" size={16} />}</button>
const VIEW = 'willow-view'

export function Today({ items, tend, settings, day, today, head, onDay, onAdd, onEdit }: Props) {
  const [list, setList] = useState(() => localStorage.getItem(VIEW) === 'list'), [sel, setSel] = useState<string | null>(null), [now, setNow] = useState(minutesNow), [closing, setClosing] = useState<string | null>(null)
  useEffect(() => { const t = setInterval(() => setNow(minutesNow()), 15_000); return () => clearInterval(t) }, [])
  useEffect(() => setSel(null), [day, list])
  const isToday = day === today, mine = items.filter((i) => i.day === day && (i.kind === 'task' || i.kind === 'event')).sort(byTime), timed = mine.filter((i) => i.start !== null), loose = mine.filter((i) => i.start === null)
  const old = isToday ? items.filter((i) => i.kind === 'task' && !i.done && i.day !== null && i.day < today) : [], someday = isToday ? items.filter((i) => i.kind === 'task' && !i.done && !i.day) : []
  const picked = timed.find((i) => i.id === sel) ?? null
  const move = async (i: Item, start: number, end: number) => { const { start: s, end: e } = i; await update(db, i.id, { start, end }); say(`${i.title}: ${clock(start)} to ${clock(end)}.`, () => update(db, i.id, { start: s, end: e })) }
  const evening = eveningDay(today, now), hello = now < 300 || now >= 1260 ? 'Good night' : now < 720 ? 'Good morning' : now < 1200 ? 'Good afternoon' : 'Good evening'
  const pick = (v: boolean) => { setList(v); localStorage.setItem(VIEW, v ? 'list' : 'circle') }
  return (
    <>
      <header><div className="top"><p className="mut">{longDay(day)}</p>{head}</div>
        <h1>{isToday ? `${hello}${settings.name ? `, ${settings.name}` : ''}` : friendlyDay(day, today)}</h1></header>
      <div className="cols"><section className="col">
        <div className="top"><button className="icon" aria-label="Day before" onClick={() => onDay(addDays(day, -1))}><Icon name="left" /></button>
          <div className="seg grow" role="group" aria-label="View"><button aria-pressed={!list} onClick={() => pick(false)}><Icon name="today" size={18} />Circle</button><button aria-pressed={list} onClick={() => pick(true)}><Icon name="list" size={18} />List</button></div>
          <button className="icon" aria-label="Day after" onClick={() => onDay(addDays(day, 1))}><Icon name="right" /></button></div>
        {!isToday && <button className="btn" onClick={() => onDay(today)}>Back to today</button>}
        {list ? <DayList items={timed} settings={settings} onAdd={(start) => onAdd({ day, start })} onEdit={onEdit} /> : <>
          <Circle items={timed} bed={settings.bed} wake={settings.wake} now={isToday ? now : null} selected={picked?.id ?? null} onSelect={setSel} onMove={(i, s, e) => void move(i, s, e)} onEmpty={(start) => onAdd({ day, start })} />
          {picked ? <div className="glass detail"><p className="mut">{clock(picked.start!)} to {clock(picked.end!)}</p><p className="title">{picked.title}</p><p className="mut">Drag the slice to move it, or a white dot to make it longer or shorter.</p><div className="two">{picked.kind === 'task' && <button className="btn main" onClick={() => void tick(picked)}>{picked.done ? 'Not done' : 'Mark done'}</button>}<button className="btn ghost" onClick={() => onEdit(picked)}>Edit</button><button className="btn ghost" onClick={() => setSel(null)}>Close</button></div></div>
            : <ul className="key"><li><i className="a-sleep" />Sleep</li>{AREAS.filter((a) => timed.some((i) => i.area === a)).map((a) => <li key={a}><i className={`a-${a}`} />{AREA_NAMES[a]}</li>)}</ul>}
          {!timed.length && <p className="mut center">Tap an empty part of the circle to plan something.</p>}
        </>}
      </section><section className="col">
        {isToday && <Morning {...{ items, settings, today, now }} mine={mine} />}
        {isToday && tend.length > 0 && <Tending all={tend} today={today} now={now} />}
        {loose.length > 0 && <Rows title={isToday ? 'Anytime today' : 'Anytime'} items={loose} day={day} onEdit={onEdit} />}
        {old.length > 0 && <Before items={old} today={today} onEdit={onEdit} />}
        {someday.length > 0 && <Rows title="No date yet" items={someday} day={day} onEdit={onEdit} />}
        {isToday && <CloseButton day={evening} today={today} late={now >= 1200 || now < 300} done={isMarked(tend, CLOSING, evening)} onOpen={() => setClosing(evening)} />}
        {isToday && settings.news && <a className="btn main" target="_blank" rel="noreferrer" href={settings.news.app === 'mail' ? 'message://' : `https://mail.google.com/mail/u/0/#search/${encodeURIComponent(`from:(${settings.news.from}) newer_than:2d`)}`}><Icon name="mail" />Open today's news email</a>}
        {!isToday && !loose.length && <p className="mut">Nothing else on this day.</p>}
      </section></div>
      {closing && <Closing items={items} all={tend} day={closing} today={today} name={settings.name} onAdd={(d) => onAdd({ day: d, kind: 'task' })} onClose={() => setClosing(null)} />}
    </>
  )
}

function CloseButton({ day, today, late, done, onOpen }: { day: string; today: string; late: boolean; done: boolean; onOpen: () => void }) {
  return <button className={`btn ${late && !done ? 'main' : 'ghost'}`} onClick={onOpen}><Icon name={done ? 'check' : 'sleep'} size={18} />{done ? 'Evening closing is done' : day === today ? 'Evening closing, 3 minutes' : 'Close yesterday, 3 minutes'}</button>
}
function Morning({ items, mine, settings, today, now }: { items: Item[]; mine: Item[]; settings: Settings; today: string; now: number }) {
  const w = useWeather(settings.city), d = w?.days[today], first = mine.find((i) => i.start !== null && i.end! > now && i.area !== 'free'), top = items.filter((i) => i.topDay === today)
  const soon = (f: (i: Item) => boolean, within: number) => items.filter((i) => f(i) && i.day! >= today && daysBetween(today, i.day!) <= within).sort((a, b) => a.day!.localeCompare(b.day!))
  const exams = soon(isExam, 120).slice(0, 2), cakes = soon(isBirthday, 7), when = (i: Item) => { const n = daysBetween(today, i.day!); return n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days` }
  const take = [...new Set(mine.map((i) => settings.take[i.area]).filter(Boolean)), ...(d && d.rain >= 40 ? ['umbrella'] : [])].join(', ')
  return (
    <div className="glass hero"><p className="s">{now < 720 ? 'This morning' : 'Your day'}</p>
      <p className="title">{w && d ? `${w.now}° and ${sky(d.code)}` : first ? first.title : 'A calm day'}</p>
      {w && d && <p>High {d.max}°, low {d.min}°{d.rain >= 20 ? `, ${d.rain}% chance of rain` : ''}</p>}
      <p>{first ? (first.start! <= now ? `Now: ${first.title} until ${clock(first.end!)}` : `Next: ${first.title} at ${clock(first.start!)}`) : 'Nothing else planned.'}</p>
      <hr /><p className="s">Top 3</p>{top.length ? <ul className="plain">{top.map((i) => <li key={i.id} className={i.done ? 'done' : ''}><Tick item={i} /><span>{i.title}</span></li>)}</ul> : <p>Tap the star on a task to choose up to three.</p>}
      {(exams.length > 0 || cakes.length > 0) && <><hr /><div className="two">{exams.length > 0 && <div><p className="s">Exams</p>{exams.map((i) => <p key={i.id}><b>{i.title} {when(i)}</b></p>)}</div>}{cakes.length > 0 && <div><p className="s">Birthdays</p>{cakes.map((i) => <p key={i.id}><b>{i.title} {when(i)}</b></p>)}</div>}</div></>}
      {take && <><hr /><p className="s">Take with you</p><p><b>{take.charAt(0).toUpperCase() + take.slice(1)}</b></p></>}
    </div>
  )
}
export function Rows({ title, items, day, onEdit }: { title: string; items: Item[]; day: string; onEdit: (i: Item) => void }) {
  const star = async (i: Item) => { if (!(await setTop(db, i.id, day, i.topDay !== day))) say('You already have three. Take the star off one first.') }
  return <div className="stack"><h2>{title}</h2><div className="glass rows">{items.map((i) => <div key={i.id} className={`row${i.done ? ' done' : ''}`}>{i.kind === 'task' ? <Tick item={i} /> : <span className={`chip a-${i.area}`}><Icon name={i.area as IconName} size={20} /></span>}<button className="open" onClick={() => onEdit(i)}><b>{i.title}</b>{sub(i) && <span className="mut">{sub(i)}</span>}</button>{i.kind === 'task' && <button className="icon star" aria-pressed={i.topDay === day} aria-label={`Top 3: ${i.title}`} onClick={() => void star(i)}><Icon name="star" fill={i.topDay === day} /></button>}</div>)}</div></div>
}
const sub = (i: Item) => [i.subtasks.length ? `${i.subtasks.filter((s) => s.done).length} of ${i.subtasks.length} steps` : '', i.place, i.waitingOn && `Waiting on ${i.waitingOn}`, i.repeat && 'Repeats'].filter(Boolean).join(' · ')
function Before({ items, today, onEdit }: { items: Item[]; today: string; onEdit: (i: Item) => void }) {
  return <div className="stack"><h2>From before</h2>{items.map((i) => <div key={i.id} className="card stack"><button className="open" onClick={() => onEdit(i)}><b>{i.title}</b></button><div className="chips"><button onClick={async () => { const { day, start, end } = i; await update(db, i.id, { day: today, start: null, end: null }); say('Moved to today.', () => update(db, i.id, { day, start, end })) }}>Today</button><button onClick={() => void tick(i)}>It's done</button><button onClick={async () => { await remove(db, i.id); say('Let go.', () => restore(db, i.id)) }}>Let it go</button></div></div>)}</div>
}
function DayList({ items, settings, onAdd, onEdit }: { items: Item[]; settings: Settings; onAdd: (start: number) => void; onEdit: (i: Item) => void }) {
  const rows: ReactNode[] = [], line = (t: number, k: string, body: ReactNode) => rows.push(<div className="line" key={k}><span className="t">{clock(t)}</span>{body}</div>)
  const gap = (from: number, to: number) => { if (to - from >= 45) line(from, `gap${from}`, <button className="card row empty" onClick={() => onAdd(from)}><span className="chip dash"><Icon name="plus" size={20} /></span><span><b>Empty, tap to add</b><span className="mut">{length(to - from)}</span></span></button>) }
  line(settings.wake, 'wake', <div className="card row"><span className="chip a-sleep"><Icon name="sleep" size={20} /></span><span><b>Wake up</b><span className="mut">Planned sleep, {clock(settings.bed)} to {clock(settings.wake)}</span></span></div>)
  let at = settings.wake
  for (const i of items) {
    gap(at, i.start!); at = Math.max(at, i.end!)
    line(i.start!, i.id, <div className={`card row${i.done ? ' done' : ''}`} style={{ minHeight: Math.min(160, 58 + (i.end! - i.start! - 60) * 0.4) }}><span className={`chip a-${i.area}`}><Icon name={i.area as IconName} size={20} /></span><button className="open" onClick={() => onEdit(i)}><b>{i.title}</b><span className="mut">{length(i.end! - i.start!)}{sub(i) && ` · ${sub(i)}`}</span></button>{i.kind === 'task' && <Tick item={i} />}</div>)
  }
  gap(at, settings.bed > settings.wake ? settings.bed : 1440)
  return <div className="stack">{rows}</div>
}
