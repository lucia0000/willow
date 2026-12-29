import { useState } from 'react'
import { db } from '../db'
import { clock, friendlyDay } from '../domain/dates'
import { AREA_NAMES, KIND_NAMES, KINDS, newItem, type Item, type Kind } from '../domain/items'
import { parse } from '../domain/parse'
import { Chips, Icon, Sheet, type IconName } from '../ui'

export interface Preset { day?: string; start?: number; kind?: Kind }
export function Capture({ preset, today, onClose, onSaved }: { preset: Preset; today: string; onClose: () => void; onSaved: (i: Item) => void }) {
  const [text, setText] = useState(''), [kind, setKind] = useState<Kind | null>(preset.kind ?? null), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const p = parse(text), start = p.start ?? preset.start ?? null, dated = p.day ?? preset.day ?? null
  const k = kind ?? (preset.start !== undefined && p.kind === 'task' && p.area !== 'study' ? 'event' : p.kind), plan = k === 'task' || k === 'event'
  const day = plan ? (dated ?? (k === 'event' ? today : null)) : k === 'expense' ? (p.day ?? today) : null, end = p.end ?? (start !== null ? Math.min(1440, start + 60) : null)
  const draft = { kind: k, title: p.title, area: p.area, day, start: plan ? start : null, end: plan && start !== null ? end : null, size: p.size, repeat: plan ? p.repeat : null, cents: k === 'expense' ? p.cents : null, currency: k === 'expense' ? p.currency : null, url: p.url }
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); if (!text.trim() || busy) return
    if (k === 'expense' && p.cents === null) return setError('How much was it? For example: coffee 2,50€')
    setBusy(true); const i = newItem(draft); await db.items.add(i); onSaved(i)
  }
  const bits = [KIND_NAMES[k], day && friendlyDay(day, today), draft.start !== null && `${clock(draft.start)} to ${clock(draft.end!)}`, draft.repeat && `repeats ${{ daily: 'every day', weekdays: 'on weekdays', weekly: 'every week', monthly: 'every month' }[draft.repeat]}`, draft.cents !== null && (draft.cents / 100).toLocaleString('en-GB', { style: 'currency', currency: draft.currency ?? 'EUR' })].filter(Boolean).join(', ')
  return (
    <Sheet title="Add something" onClose={onClose}><form className="stack" onSubmit={save}>
      <input id="capture" className="huge" aria-label="What is it?" placeholder="dentist Tuesday 5pm" autoFocus autoComplete="off" enterKeyHint="done" value={text} onChange={(e) => { setText(e.target.value); setError('') }} />
      <div className="card inset row" aria-live="polite"><span className={`chip ${plan ? `a-${p.area}` : ''}`}><Icon name={(plan ? p.area : k) as IconName} size={20} /></span><span><b>{text.trim() ? p.title : 'Type it the way you would say it'}</b><span className="mut">{text.trim() ? bits : preset.start !== undefined ? `For ${friendlyDay(dated ?? today, today).toLowerCase()} at ${clock(preset.start)}` : AREA_NAMES.study + ', gym, coffee 2,50€, a link…'}</span></span></div>
      <Chips label="Type" value={k} options={KINDS.map((x) => [x, KIND_NAMES[x]] as const)} onPick={setKind} />
      {error && <p className="note" role="alert">{error}</p>}<button className="btn main" disabled={!text.trim() || busy}>Save</button>
    </form></Sheet>
  )
}
