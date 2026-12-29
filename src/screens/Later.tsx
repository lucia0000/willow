import { useEffect, useRef, type ReactNode } from 'react'
import type { Item, Kind } from '../domain/items'
import { Icon } from '../ui'

/** The garden sample, on its own page. The shop, points and slow growing arrive in stage 3. */
export function Garden() {
  const ref = useRef<HTMLIFrameElement>(null)
  useEffect(() => { ref.current?.focus() }, [])
  return <iframe ref={ref} className="garden" title="Willow garden" src={`${import.meta.env.BASE_URL}garden/index.html`} />
}
const GROUPS: [Kind, string][] = [['idea', 'Ideas'], ['link', 'Links'], ['note', 'Notes'], ['expense', 'Expenses']]
export function Shelf({ items, head, onEdit, onAdd }: { items: Item[]; head: ReactNode; onEdit: (i: Item) => void; onAdd: () => void }) {
  const any = items.some((i) => GROUPS.some(([k]) => k === i.kind))
  return <><header><div className="top"><p className="mut">Saved for later</p>{head}</div><h1>Shelf</h1></header><p className="mut">Everything you save waits here until its own shelf is ready.</p>
    {!any && <button className="btn ghost" onClick={onAdd}>Save your first idea</button>}
    <div className="cols">{GROUPS.map(([k, n]) => { const list = items.filter((i) => i.kind === k).sort((a, b) => b.createdAt - a.createdAt); return list.length > 0 && <section key={k} className="stack"><h2>{n}</h2><div className="glass rows">{list.map((i) => <button key={i.id} className="row" onClick={() => onEdit(i)}><span className="chip"><Icon name={k as 'idea'} size={20} /></span><span className="grow"><b>{i.title}</b>{(i.cents !== null || i.notes) && <span className="mut one">{i.cents !== null ? (i.cents / 100).toLocaleString('en-GB', { style: 'currency', currency: i.currency ?? 'EUR' }) : i.notes}</span>}</span></button>)}</div></section> })}</div></>
}
