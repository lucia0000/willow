import { useEffect, useRef, useState } from 'react'
import { arc, dragged, lanes, minuteAt, point, snap, turn, type DragMode } from '../domain/circle'
import { clock, length } from '../domain/dates'
import type { Item } from '../domain/items'
import { iconPath, type IconName } from '../ui'

const R = 138, W = 46
interface Props { items: Item[]; bed: number; wake: number; now: number | null; selected: string | null; onSelect: (id: string | null) => void; onMove: (i: Item, start: number, end: number) => void; onEmpty: (start: number) => void }

export function Circle({ items, bed, wake, now, selected, onSelect, onMove, onEmpty }: Props) {
  const svg = useRef<SVGSVGElement>(null), drag = useRef<{ item: Item; mode: DragMode; at: number; sum: number; went: boolean } | null>(null)
  const [live, setLive] = useState<{ id: string; start: number; end: number } | null>(null)
  useEffect(() => { const s = svg.current!, stop = (e: TouchEvent) => { if (drag.current) e.preventDefault() }; s.addEventListener('touchmove', stop, { passive: false }); return () => s.removeEventListener('touchmove', stop) }, [])
  const at = (e: { clientX: number; clientY: number }) => { const b = svg.current!.getBoundingClientRect(); return minuteAt(e.clientX - b.left - b.width / 2, e.clientY - b.top - b.height / 2) }
  const shown = items.map((i) => (live?.id === i.id ? { ...i, start: live.start, end: live.end } : i)), lane = lanes(shown), sel = shown.find((i) => i.id === selected)
  const grab = (i: Item, mode: DragMode) => (e: React.PointerEvent) => { if (i.id !== selected || e.button !== 0) return; e.stopPropagation(); svg.current!.setPointerCapture(e.pointerId); drag.current = { item: i, mode, at: at(e), sum: 0, went: false } }
  const move = (e: React.PointerEvent) => {
    const d = drag.current; if (!d) return
    const m = at(e); d.sum += turn(d.at, m); d.at = m; if (Math.abs(d.sum) > 6) d.went = true
    if (d.went) { const [start, end] = dragged(d.item.start!, d.item.end!, d.sum, d.mode); setLive({ id: d.item.id, start, end }) }
  }
  const drop = (e: React.PointerEvent) => {
    const d = drag.current; drag.current = null
    if (d?.went && live && e.type === 'pointerup' && (live.start !== d.item.start || live.end !== d.item.end)) onMove(d.item, live.start, live.end)
    if (d) setLive(null)
  }
  const slice = (i: Item) => {
    const { lane: l, of } = lane.get(i.id)!, w = W / of, r = R + W / 2 - w * (l + 0.5), mid = (i.start! + i.end!) / 2, [x, y] = point(mid, r), on = i.id === selected, wide = i.end! - i.start! >= 40 && of === 1
    return (
      <g key={i.id} className={`slice a-${i.area}${sel && !on ? ' dim' : ''}${i.done ? ' done' : ''}${on ? ' on' : ''}`} role="button" tabIndex={0} aria-label={`${i.title}, ${clock(i.start!)} to ${clock(i.end!)}${i.done ? ', done' : ''}`} aria-pressed={on}
        onPointerDown={grab(i, 'move')} onClick={(e) => { e.stopPropagation(); if (!on) onSelect(i.id) }} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(on ? null : i.id) } else if (on && /^Arrow(Left|Right)$/.test(e.key)) { e.preventDefault(); onMove(i, ...dragged(i.start!, i.end!, e.key === 'ArrowRight' ? 15 : -15, 'move')) } }}>
        <path className="edge" d={arc(i.start! + 1, Math.max(i.start! + 7, i.end! - 1), r)} fill="none" strokeWidth={w - (of > 1 ? 1 : 0)} />
        <path className="fill" d={arc(i.start! + 3, Math.max(i.start! + 5, i.end! - 3), r)} fill="none" strokeWidth={w - (of > 1 ? 3 : 2)} />
        {i.end! - i.start! >= 30 && <path className="gloss" d={arc(i.start! + 9, i.end! - 9, r + w / 2 - 4)} fill="none" strokeWidth={2} />}
        {wide && <svg x={x - 10} y={y - 10} width="20" height="20" viewBox="0 0 24 24" className="glyph"><path d={iconPath(i.area as IconName)} /></svg>}
      </g>
    )
  }
  const sleepEnd = wake > bed ? wake : wake + 1440, [sx, sy] = point((bed + sleepEnd) / 2, R)
  const [h1, h2] = now === null ? [[0, 0], [0, 0]] : [point(now, 62), point(now, R + W / 2 + 3)]
  return (
    <svg ref={svg} className="circle" viewBox="0 0 360 360" role="group" aria-label="Your day as a 24-hour circle" onPointerMove={move} onPointerUp={drop} onPointerCancel={drop} onClick={(e) => { if (e.target === svg.current) onSelect(null) }}>
      <defs><radialGradient id="lens" className="lens" cx=".35" cy=".25" r=".85"><stop offset="0" stopOpacity=".85" /><stop offset=".55" stopOpacity=".3" /><stop offset="1" stopOpacity=".6" /></radialGradient></defs>
      <circle className="lens" cx="180" cy="180" r="94" fill="url(#lens)" /><circle className="lens lens-rim" cx="180" cy="180" r="94" />
      <circle className="track" cx="180" cy="180" r={R} fill="none" strokeWidth={W} onClick={(e) => { e.stopPropagation(); if (selected) onSelect(null); else onEmpty(Math.min(1410, Math.floor(at(e) / 30) * 30)) }} />
      <circle className="rim" cx="180" cy="180" r={R + W / 2} /><circle className="rim" cx="180" cy="180" r={R - W / 2} />
      <g className={`slice a-sleep${sel ? ' dim' : ''}`} role="img" aria-label={`Planned sleep, ${clock(bed)} to ${clock(wake)}`}><path className="edge" d={arc(bed + 1, sleepEnd - 1, R)} fill="none" strokeWidth={W} /><path className="fill" d={arc(bed + 3, sleepEnd - 3, R)} fill="none" strokeWidth={W - 2} /><path className="gloss" d={arc(bed + 9, sleepEnd - 9, R + W / 2 - 4)} fill="none" strokeWidth={2} /><svg x={sx - 10} y={sy - 10} width="20" height="20" viewBox="0 0 24 24" className="glyph"><path d={iconPath('sleep')} /></svg></g>
      {shown.filter((i) => i.start !== null).map(slice)}
      <g className="ticks" aria-hidden="true">{Array.from({ length: 24 }, (_, h) => { const a = point(h * 60, 109), b = point(h * 60, h % 6 ? 105 : 101); return <path key={h} d={`M${a}L${b}`} /> })}{[0, 6, 12, 18].map((h) => { const [x, y] = point(h * 60, 172); return <text key={h} x={x} y={y + 4} textAnchor="middle">{String(h).padStart(2, '0')}</text> })}</g>
      {sel ? <>{(['start', 'end'] as const).map((m) => { const { lane: l, of } = lane.get(sel.id)!, [x, y] = point(sel[m]!, R + W / 2 - (W / of) * (l + 0.5)); return <g key={m} className="handle" onPointerDown={grab(items.find((i) => i.id === sel.id)!, m)}><circle cx={x} cy={y} r="22" fill="transparent" /><circle cx={x} cy={y} r="12" className="knob" /></g> })}</>
        : now !== null && <g className="hand" aria-hidden="true"><path d={`M${h1}L${h2}`} /><circle cx={h2[0]} cy={h2[1]} r="5" /></g>}
      <text className="big" x="180" y="190" textAnchor="middle">{sel ? length(sel.end! - sel.start!) : now === null ? length(items.reduce((n, i) => n + (i.start === null ? 0 : i.end! - i.start), 0)) : clock(now)}</text>
      <text className="small" x="180" y="212" textAnchor="middle">{sel ? `${clock(sel.start!)} to ${clock(sel.end!)}` : now === null ? 'planned' : 'now'}</text>
    </svg>
  )
}
export { snap }
