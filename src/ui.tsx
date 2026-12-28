import { useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react'

const ICONS = {
  today: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM12 2v2M12 20v2M2 12h2M20 12h2', week: 'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM3 10h18M8 3v4M16 3v4',
  garden: 'M12 21v-9M12 14c-5 0-7-3-7-7 5 0 7 3 7 7zM12 12c0-4 2-7 7-7 0 5-3 7-7 7z', shelf: 'M4 4h4v16H4zM8 4h4v16H8zM13.5 5l3.8-1 3.7 15-3.8 1z', me: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21c1-5 15-5 16 0',
  plus: 'M12 5v14M5 12h14', search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l5 5', list: 'M8 6h13M8 12h13M8 18h13M3.5 6h.1M3.5 12h.1M3.5 18h.1', x: 'M6 6l12 12M18 6L6 18', check: 'M5 12l5 5 9-10', left: 'M15 5l-7 7 7 7', right: 'M9 5l7 7-7 7',
  star: 'M12 3.5l2.6 5.4 5.9.8-4.300 4.100 1 5.900-5.200-2.800-5.200 2.800 1-5.900L3.500 9.700l5.900-.8z', mail: 'M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM3 7l9 7 9-7',
  sleep: 'M19 14.500A8 8 0 1 1 10 4a6.500 6.500 0 0 0 9 10.500z', class: 'M2 9l10-5 10 5-10 5zM6 11.500V17c3 2.500 9 2.500 12 0v-5.500', free: 'M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5zM16 10h2a2 2 0 0 1 0 5h-2M8 3v3M12 3v3', study: 'M4 20l1-5L16 4l4 4L9 19z', gym: 'M3 9v6M6 7v10M18 7v10M21 9v6M6 12h12',
  read: 'M4 5c3-1 6-1 8 1 2-2 5-2 8-1v14c-3-1-6-1-8 1-2-2-5-2-8-1zM12 6v14', other: 'M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14z', note: 'M6 3h9l4 4v14H6zM9 11h7M9 15h7', link: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1', idea: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.500 11v1.500h7V14A6 6 0 0 0 12 3z', expense: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM15 9.500c-3-2-6 0-6 2.500s3 4.500 6 2.500M8 12h4',
} as const
export type IconName = keyof typeof ICONS
export const iconPath = (n: IconName) => ICONS[n]
export const Icon = ({ name, size = 22, fill }: { name: IconName; size?: number; fill?: boolean }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={fill ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[name]} /></svg>
)
export const Dots = () => (
  <svg className="dots" width="120" height="40" aria-hidden="true"><defs><pattern id="dots" width="10" height="10" patternUnits="userSpaceOnUse"><circle cx="5" cy="5" r="2" fill="#B9CDF2" /></pattern></defs><rect width="120" height="40" fill="url(#dots)" opacity=".55" /></svg>
)
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal() }, [])
  return (
    <dialog ref={ref} className="sheet" aria-label={title} onCancel={(e) => { e.preventDefault(); onClose() }} onClick={(e) => { if (e.target === ref.current) onClose() }}>
      <div className="sheet-in"><div className="top"><h2>{title}</h2><button className="icon" onClick={onClose} aria-label="Close"><Icon name="x" size={26} /></button></div>{children}</div>
    </dialog>
  )
}
export function Chips<T extends string>({ value, options, onPick, label }: { value: T | null; options: readonly (readonly [T, string])[]; onPick: (v: T) => void; label: string }) {
  return <div className="chips" role="group" aria-label={label}>{options.map(([v, n]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => onPick(v)}>{n}</button>)}</div>
}

interface Toast { text: string; undo?: () => unknown }
let toast: Toast | null = null, timer = 0
const watchers = new Set<() => void>()
export function say(text: string, undo?: () => unknown) {
  toast = { text, undo }; watchers.forEach((f) => f()); clearTimeout(timer)
  timer = window.setTimeout(() => { toast = null; watchers.forEach((f) => f()) }, 6000)
}
export function ToastHost() {
  const t = useSyncExternalStore((f) => { watchers.add(f); return () => watchers.delete(f) }, () => toast)
  return <div className="toast-host" role="status">{t && <div className="toast"><span>{t.text}</span>{t.undo && <button onClick={() => { void t.undo!(); toast = null; watchers.forEach((f) => f()) }}>Undo</button>}</div>}</div>
}
