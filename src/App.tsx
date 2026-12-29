import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { db, DEFAULTS, type Settings } from './db'
import { localDay } from './domain/dates'
import type { Item } from './domain/items'
import { remove } from './actions'
import type { Tend } from './domain/tend'
import { seed } from './tending'
import { Capture, type Preset } from './screens/Capture'
import { Edit } from './screens/Edit'
import { Lock, Setup } from './screens/Gate'
import { Garden, Shelf } from './screens/Later'
import { Me } from './screens/Me'
import { PointsButton } from './screens/Points'
import { Search } from './screens/Search'
import { useSync } from './screens/Sync'
import { Today } from './screens/Today'
import { Week } from './screens/Week'
import { Icon, say, ToastHost, type IconName } from './ui'

const AWAY = 5 * 60_000
export type Tab = 'today' | 'week' | 'garden' | 'shelf' | 'me'

export function App() {
  const gate = useLiveQuery(async () => ({ pass: (await db.device.get('passcode')) !== undefined, settings: (await db.settings.get('main')) ?? null }), [])
  const [open, setOpen] = useState(false)
  useEffect(() => {
    let left = 0
    const change = () => {
      document.body.classList.toggle('away', document.hidden)
      if (document.hidden) left = Date.now()
      else if (left && Date.now() - left > AWAY) setOpen(false)
    }
    document.addEventListener('visibilitychange', change)
    return () => document.removeEventListener('visibilitychange', change)
  }, [])
  if (!gate) return null
  if (!gate.settings || !gate.pass) return <><Setup settings={gate.settings} onDone={() => setOpen(true)} /><ToastHost /></>
  return <>{open ? <Main settings={{ ...DEFAULTS, ...gate.settings }} onLock={() => setOpen(false)} /> : <Lock onOpen={() => setOpen(true)} />}<ToastHost /></>
}

function Main({ settings, onLock }: { settings: Settings; onLock: () => void }) {
  const all = useLiveQuery(() => db.items.filter((i) => !i.deletedAt).toArray(), [])
  const tend = useLiveQuery(() => db.tend.toArray(), []) as Tend[] | undefined
  useEffect(() => { void seed(db) }, [])
  const [tab, setTab] = useState<Tab>('today'), [today, setToday] = useState(localDay), [day, setDay] = useState(today)
  const [capture, setCapture] = useState<Preset | null>(null), [edit, setEdit] = useState<Item | null>(null), [search, setSearch] = useState(false)
  const seen = useRef(today)
  useEffect(() => { // a new day starts on its own, even when the app stays open
    const t = window.setInterval(() => { const d = localDay(); if (d !== seen.current) { setDay((x) => (x === seen.current ? d : x)); seen.current = d; setToday(d) } }, 20_000)
    return () => clearInterval(t)
  }, [])
  useEffect(() => { // N adds something, / searches
    const key = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]') || /INPUT|TEXTAREA|SELECT/.test((e.target as Element).tagName)) return
      if (e.key === 'n') { e.preventDefault(); setCapture({}) } else if (e.key === '/') { e.preventDefault(); setSearch(true) }
    }
    addEventListener('keydown', key); return () => removeEventListener('keydown', key)
  }, [])
  useSync()
  const { needRefresh: [fresh], updateServiceWorker } = useRegisterSW()
  if (!all || !tend) return null
  const items = all as Item[], go = (t: Tab) => { setTab(t); if (t === 'today') setDay(today); scrollTo(0, 0) }
  const tabs: [Tab, string, IconName][] = [['today', 'Today', 'today'], ['week', 'Week', 'week'], ['garden', 'Garden', 'garden'], ['shelf', 'Shelf', 'shelf']]
  const shown = tabs.filter(([t]) => !settings.hidden.includes(t as never)), half = Math.ceil(shown.length / 2)
  const button = ([t, n, i]: (typeof tabs)[number]) => <button key={t} className="tab" aria-current={tab === t ? 'page' : undefined} onClick={() => go(t)}><Icon name={i} /><span>{n}</span></button>
  const head = <div className="icons"><button className="icon" aria-label="Search" onClick={() => setSearch(true)}><Icon name="search" size={24} /></button><button className="icon" aria-label="Me" aria-current={tab === 'me' ? 'page' : undefined} onClick={() => go('me')}><Icon name="me" size={24} /></button></div>
  return (
    <div className="shell">
      <main className={tab}>
        {fresh && <div className="card row"><p className="grow"><b>A new version is ready</b></p><button className="btn main" onClick={() => void updateServiceWorker(true)}>Update</button></div>}
        {tab === 'today' && <Today {...{ items, tend, settings, day, today, head }} onDay={setDay} onAdd={setCapture} onEdit={setEdit} />}
        {tab === 'week' && <Week {...{ items, settings, today, head }} onOpen={(d) => { setDay(d); setTab('today'); scrollTo(0, 0) }} />}
        {tab === 'garden' && <div className="plot"><Garden /><PointsButton today={today} /></div>}
        {tab === 'shelf' && <Shelf items={items} head={head} onEdit={setEdit} onAdd={() => setCapture({ kind: 'idea' })} />}
        {tab === 'me' && <Me settings={settings} head={head} onLock={onLock} />}
      </main>
      <nav className="bar" aria-label="Main">{shown.slice(0, half).map(button)}<button className="add" aria-label="Add something" onClick={() => setCapture(tab === 'today' && day !== today ? { day } : {})}><Icon name="plus" size={26} /></button>{shown.slice(half).map(button)}</nav>
      {capture && <Capture preset={capture} today={today} onClose={() => setCapture(null)} onSaved={(i) => { setCapture(null); say(savedText(i, today), () => remove(db, i.id)) }} />}
      {edit && <Edit id={edit.id} today={today} onClose={() => setEdit(null)} />}
      {search && <Search items={items} onClose={() => setSearch(false)} onPick={(i) => { setSearch(false); setEdit(i) }} />}
    </div>
  )
}
const savedText = (i: Item, today: string) => (i.kind === 'note' || i.kind === 'idea' || i.kind === 'link' || i.kind === 'expense' ? 'Saved. You can find it in Shelf.' : !i.day ? 'Saved under tasks with no date.' : i.day === today ? 'Added to today.' : 'Saved.')
