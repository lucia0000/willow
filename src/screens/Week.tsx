import { useState, type ReactNode } from 'react'
import { update } from '../actions'
import { db, type Settings } from '../db'
import { addDays, friendlyDay, longDay, mondayOf, toDate, localDay, weekday } from '../domain/dates'
import { byTime, dayLoad, suggestMove, type Item } from '../domain/items'
import { Icon, say } from '../ui'

const hours = (min: number) => `${Math.round(min / 6) / 10}`.replace('.0', '')
export function Week({ items, settings, today, head, onOpen }: { items: Item[]; settings: Settings; today: string; head: ReactNode; onOpen: (d: string) => void }) {
  const [at, setAt] = useState(today), [month, setMonth] = useState(false), [skip, setSkip] = useState<string[]>([])
  const cap = settings.capacity, mon = mondayOf(at), days = Array.from({ length: 7 }, (_, n) => addDays(mon, n))
  const idea = month ? null : days.filter((d) => d >= today && !skip.includes(d)).map((d) => suggestMove(items, d, cap)).find((x) => x) ?? null
  const step = (n: number) => { if (!month) return setAt(addDays(at, n * 7)); const d = toDate(at); d.setDate(1); d.setMonth(d.getMonth() + n); setAt(localDay(d)) }
  const first = `${at.slice(0, 7)}-01`, cells = Array.from({ length: 42 }, (_, n) => addDays(mondayOf(first), n)).filter((_, n, a) => n < 35 || a[35]!.slice(0, 7) === at.slice(0, 7))
  const title = month ? toDate(at).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) : mon === mondayOf(today) ? 'Your week' : `Week of ${toDate(mon).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}`
  return (
    <><header><div className="top"><p className="mut">{month ? 'Month' : `${toDate(mon).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} to ${toDate(days[6]!).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`}</p>{head}</div><h1>{title}</h1></header>
      <div className="top"><button className="icon" aria-label="Before" onClick={() => step(-1)}><Icon name="left" /></button><div className="seg grow" role="group" aria-label="View"><button aria-pressed={!month} onClick={() => setMonth(false)}>Week</button><button aria-pressed={month} onClick={() => setMonth(true)}>Month</button></div><button className="icon" aria-label="After" onClick={() => step(1)}><Icon name="right" /></button></div>
      {idea && <div className="card pink stack"><p><b>{friendlyDay(idea.from, today)} is {hours(idea.over)} h too full.</b></p><p>Move {idea.items.map((i) => i.title).join(' and ')} to {friendlyDay(idea.to, today).replace(/^To(?=day|morrow)/, 'to')}?</p><div className="two"><button className="btn ink" onClick={async () => { const old = idea.items; await Promise.all(old.map((i) => update(db, i.id, { day: idea.to, start: null, end: null }))); say('Moved.', () => Promise.all(old.map((i) => update(db, i.id, { day: i.day, start: i.start, end: i.end })))) }}>Move {idea.items.length > 1 ? 'them' : 'it'}</button><button className="btn line" onClick={() => setSkip([...skip, idea.from])}>Leave it</button></div></div>}
      {month ? <div className="month">{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, n) => <span key={n} className="mut center">{d}</span>)}{cells.map((d) => { const n = items.filter((i) => i.day === d && (i.kind === 'task' || i.kind === 'event')).length; return <button key={d} className={`${d.slice(0, 7) === at.slice(0, 7) ? '' : 'out'}${d === today ? ' now' : ''}`} aria-label={`${longDay(d)}, ${n} planned`} onClick={() => onOpen(d)}><b>{Number(d.slice(8))}</b><span>{n > 0 && Array.from({ length: Math.min(n, 3) }, (_, x) => <i key={x} />)}</span></button> })}</div>
        : <div className="days">{days.map((d) => { const min = dayLoad(items, d), list = items.filter((i) => i.day === d && (i.kind === 'task' || i.kind === 'event')).sort(byTime); return <button key={d} className={`card dayc${d === today ? ' now' : ''}`} onClick={() => onOpen(d)}><span className="top"><b>{toDate(d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' })}{d === today ? ', today' : ''}</b><span className="mut">{hours(min)} h of {hours(cap)}</span></span><span className="meter"><i className={min > cap ? 'over' : ''} style={{ width: `${Math.min(100, (min / cap) * 100)}%` }} /></span>{list.length > 0 && <span className="mut one">{list.map((i) => i.title).join(', ')}</span>}</button> })}</div>}
    </>
  )
}
export { weekday }
