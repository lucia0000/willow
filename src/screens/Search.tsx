import { useState } from 'react'
import { friendlyDay } from '../domain/dates'
import { KIND_NAMES, type Item } from '../domain/items'
import { Sheet } from '../ui'
const flat = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
export function Search({ items, onClose, onPick }: { items: Item[]; onClose: () => void; onPick: (i: Item) => void }) {
  const [q, setQ] = useState(''), words = flat(q).split(/\s+/).filter(Boolean)
  const found = words.length ? items.filter((i) => { const t = flat([i.title, i.notes, i.waitingOn, i.place ?? '', i.url ?? '', KIND_NAMES[i.kind], ...i.subtasks.map((s) => s.title)].join(' ')); return words.every((w) => t.includes(w)) }).sort((a, b) => (b.day ?? '').localeCompare(a.day ?? '')).slice(0, 60) : []
  return <Sheet title="Search" onClose={onClose}><div className="stack"><input id="q" className="huge" type="search" aria-label="Search everything" placeholder="Search everything" autoFocus value={q} onChange={(e) => setQ(e.target.value)} />{found.map((i) => <button key={i.id} className={`card row inset${i.done ? ' done' : ''}`} onClick={() => onPick(i)}><span className="grow"><b>{i.title}</b><span className="mut">{KIND_NAMES[i.kind]}{i.day ? `, ${friendlyDay(i.day)}` : ''}{i.done ? ', done' : ''}</span></span></button>)}{words.length > 0 && !found.length && <p className="mut">Nothing with those words.</p>}</div></Sheet>
}
