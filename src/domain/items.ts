import { addDays, daysBetween, toDate, localDay, weekday } from './dates'

export const AREAS = ['study', 'class', 'gym', 'read', 'free', 'other'] as const
export type Area = (typeof AREAS)[number]
export const AREA_NAMES: Record<Area, string> = { study: 'Study', class: 'Class', gym: 'Gym', read: 'Read', free: 'Free time', other: 'Other' }
export const KINDS = ['task', 'event', 'note', 'expense', 'idea', 'link'] as const
export type Kind = (typeof KINDS)[number]
export const KIND_NAMES: Record<Kind, string> = { task: 'Task', event: 'Event', note: 'Note', expense: 'Expense', idea: 'Idea', link: 'Link' }
export type Size = 'small' | 'medium' | 'big'
export type Repeat = 'daily' | 'weekdays' | 'weekly' | 'monthly'
export interface Subtask { id: string; title: string; done: boolean }

export interface Item {
  id: string
  kind: Kind
  title: string
  area: Area
  /** Missing for things with no date. */
  day: string | null
  /** Minutes after midnight. Both are set, or neither. */
  start: number | null
  end: number | null
  done: boolean
  doneAt: number | null
  /** Kept when a tick from an earlier day is taken back, so the points can show why. */
  undone?: { was: number; at: number } | null
  /** Where she will do it. */
  place?: string
  size: Size
  repeat: Repeat | null
  subtasks: Subtask[]
  notes: string
  waitingOn: string
  /** The day this is one of the top 3. */
  topDay: string | null
  cents: number | null
  currency: 'EUR' | 'USD' | null
  url: string | null
  createdAt: number
  /** Decides which copy wins when devices sync. */
  updatedAt: number
  /** Deleted things keep a mark, so the deletion can reach other devices too. */
  deletedAt: number | null
}

export function newItem(part: Partial<Item> & Pick<Item, 'kind' | 'title'>, now = Date.now()): Item {
  return {
    id: crypto.randomUUID(), area: 'other', day: null, start: null, end: null, done: false, doneAt: null, size: 'medium', repeat: null,
    subtasks: [], notes: '', waitingOn: '', topDay: null, cents: null, currency: null, url: null, createdAt: now, updatedAt: now, deletedAt: null, ...part,
  }
}

const HOURS: Record<Size, number> = { small: 0.25, medium: 1, big: 2 }
/** Planned minutes: the real length when there is one, otherwise a guess from the size. Free time does not count. */
export const load = (i: Item) => (i.area === 'free' || (i.kind !== 'task' && i.kind !== 'event') ? 0 : i.start !== null && i.end !== null ? i.end - i.start : i.kind === 'task' ? HOURS[i.size] * 60 : 0)
export const dayLoad = (items: Item[], day: string) => items.filter((i) => i.day === day && !i.deletedAt).reduce((n, i) => n + load(i), 0)

export const byTime = (a: Item, b: Item) => (a.start ?? 9999) - (b.start ?? 9999) || a.createdAt - b.createdAt
export const isExam = (i: Item) => i.day !== null && /\bexam(en|s)?\b/i.test(i.title) && !/\b(study|review|repasar|prepare)\b/i.test(i.title)
export const isBirthday = (i: Item) => i.day !== null && /\bbirthday\b/i.test(i.title)

export function nextRepeat(day: string, r: Repeat): string {
  if (r === 'daily') return addDays(day, 1)
  if (r === 'weekly') return addDays(day, 7)
  if (r === 'weekdays') { let d = addDays(day, 1); while (weekday(d) > 4) d = addDays(d, 1); return d }
  const d = toDate(day), wanted = d.getDate()
  d.setDate(1); d.setMonth(d.getMonth() + 1)
  d.setDate(Math.min(wanted, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()))
  return localDay(d)
}

export interface MoveIdea { items: Item[]; from: string; to: string; over: number }
/** When a day is too full, suggests moving open tasks (never events or top-3 tasks) to the emptiest day of the next six. */
export function suggestMove(items: Item[], day: string, capacity: number): MoveIdea | null {
  const over = dayLoad(items, day) - capacity
  if (over <= 0) return null
  const can = items.filter((i) => i.day === day && !i.deletedAt && i.kind === 'task' && !i.done && !i.repeat && i.topDay !== day).sort((a, b) => load(b) - load(a))
  const days = Array.from({ length: 6 }, (_, n) => addDays(day, n + 1)).sort((a, b) => dayLoad(items, a) - dayLoad(items, b) || daysBetween(b, a))
  const to = days[0]!, room = capacity - dayLoad(items, to), pick: Item[] = []
  let moved = 0
  for (const i of can) { if (moved >= over) break; if (moved + load(i) <= room) { pick.push(i); moved += load(i) } }
  return pick.length ? { items: pick, from: day, to, over } : null
}
