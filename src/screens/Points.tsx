import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { db } from '../db'
import { friendlyDay } from '../domain/dates'
import { entries, total } from '../domain/tend'
import { Icon, Sheet } from '../ui'

/** All points, counted fresh from what was ticked. */
const usePoints = () => useLiveQuery(async () => entries(await db.items.filter((i) => i.done || !!i.undone).toArray(), await db.tend.toArray()), [])
const num = (n: number) => (n < 0 ? `−${-n}` : String(n))
export function PointsButton({ today }: { today: string }) {
  const list = usePoints(), [open, setOpen] = useState(false); if (!list) return null
  return <><button className="points" onClick={() => setOpen(true)}><Icon name="garden" size={18} />{num(total(list))} points</button>{open && <Points today={today} onClose={() => setOpen(false)} />}</>
}
function Points({ today, onClose }: { today: string; onClose: () => void }) {
  const list = usePoints() ?? [], [days, setDays] = useState(7), all = total(list), now = total(list.filter((e) => e.day === today)), groups = [...new Set(list.map((e) => e.day))]
  return <Sheet title="Garden points" onClose={onClose}><div className="glass"><p className="mut">Ready to spend</p><p className="num">{num(all)}</p><p>{all < 0 ? `Earn ${-all} more to get back to zero. Everything in your garden stays.` : now > 0 ? `${now} points earned today` : 'Tick a task, a habit or a routine to earn some.'}</p></div>
    <p className="mut">The garden shop comes later. Your points wait for it.</p>
    {groups.slice(0, days).map((d) => <div key={d} className="stack"><h2>{friendlyDay(d, today)}</h2><div className="glass rows">{list.filter((e) => e.day === d).map((e) => <div key={e.id} className="row"><span className="grow"><b>{e.title}</b><span className="mut">{e.what}</span></span><b className="p">{e.points > 0 ? '+' : ''}{num(e.points)}</b></div>)}</div></div>)}
    {groups.length > days && <button className="btn ghost" onClick={() => setDays(days + 14)}>Show earlier days</button>}</Sheet>
}
