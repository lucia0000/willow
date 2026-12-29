import { addDays, isDay, localDay, mondayOf } from './dates'
import type { Item, Size } from './items'

/** Habits, routines and what was ticked. Points are never stored as a total: they are always counted from these and from done tasks, so devices cannot disagree. */
interface Base { id: string; updatedAt: number; deletedAt: number | null }
export interface Habit extends Base { type: 'habit'; title: string; times: number; size: Size; order: number }
export interface Step { id: string; title: string; min: number | null }
export interface Routine extends Base { type: 'routine'; title: string; steps: Step[]; size: Size; order: number }
/** One tick of one thing on one day. The id holds both, so ticking on two devices still counts once. */
export interface Mark extends Base { type: 'mark'; of: string; day: string; points: number }
/** The day of the last fresh start. Ticks before it no longer fill this week's circles. */
export interface Fresh extends Base { type: 'fresh'; day: string }
export type Tend = Habit | Routine | Mark | Fresh

export const POINTS: Record<Size, number> = { small: 5, medium: 10, big: 25 }
/** Tasks finished before habits and points existed do not count. */
export const POINTS_FROM = '2026-12-29'
export const CLOSING = 'closing', NIGHT = 'routine-night'
export const markId = (of: string, day: string) => `${of}@${day}`

const SIZES: unknown[] = ['small', 'medium', 'big'], text = (s: unknown) => typeof s === 'string'
export function goodTend(t: Tend, id: string): boolean {
  if (!t || t.id !== id || !text(id) || !Number.isFinite(t.updatedAt) || !(t.deletedAt === null || Number.isFinite(t.deletedAt))) return false
  if (t.type === 'habit') return text(t.title) && Number.isInteger(t.times) && t.times >= 1 && t.times <= 7 && SIZES.includes(t.size) && Number.isFinite(t.order)
  if (t.type === 'routine') return text(t.title) && SIZES.includes(t.size) && Number.isFinite(t.order) && Array.isArray(t.steps) && t.steps.every((s) => text(s?.id) && text(s.title) && (s.min === null || (Number.isFinite(s.min) && s.min > 0)))
  if (t.type === 'mark') return text(t.of) && isDay(t.day) && Number.isFinite(t.points)
  return t.type === 'fresh' && isDay(t.day)
}

const habit = (id: string, title: string, times: number, size: Size, order: number): Habit => ({ type: 'habit', id: `habit-${id}`, title, times, size, order, updatedAt: 1, deletedAt: null })
const routine = (id: string, title: string, order: number, steps: [string, number][]): Routine => ({ type: 'routine', id: `routine-${id}`, title, order, size: 'medium', steps: steps.map(([t, min], n) => ({ id: `${id}-${n}`, title: t, min })), updatedAt: 1, deletedAt: null })
/** The first set. Fixed names and the oldest possible date, so two devices share them and any change she makes wins. */
export const FIRST: Tend[] = [
  habit('gym', 'Gym', 4, 'medium', 1), habit('running', 'Running', 2, 'medium', 2), habit('pilates', 'Pilates', 2, 'medium', 3), habit('reading', 'Reading', 5, 'small', 4),
  habit('writing', 'Writing', 3, 'small', 5), habit('reflection', 'Reflection', 3, 'small', 6), habit('cleaning', 'Cleaning', 2, 'medium', 7),
  routine('morning', 'Morning', 1, [['Open the curtains', 1], ['Make the bed', 2], ['Wash and brush teeth', 5], ['Get dressed', 5], ['Breakfast', 15]]),
  routine('study', 'Study', 2, [['Clear the desk', 3], ['Put your phone away', 1], ['Choose what to study', 2], ['Open your notes', 2]]),
  routine('night', 'Night', 3, [['Pack your bag for tomorrow', 5], ['Tidy your desk', 5], ['Shower', 10], ['Brush teeth', 3], ['Read in bed', 15]]),
]

/** The evening belongs to the day before until 5:00. */
export const eveningDay = (today: string, now: number) => (now < 300 ? addDays(today, -1) : today)
export const isMarked = (all: Tend[], of: string, day: string) => all.some((t) => t.id === markId(of, day) && !t.deletedAt)
export function weekCount(all: Tend[], of: string, day: string) {
  const fresh = all.find((t) => t.type === 'fresh' && !t.deletedAt) as Fresh | undefined, monday = mondayOf(day), end = addDays(monday, 6)
  const from = fresh && fresh.day > monday && fresh.day <= end ? fresh.day : monday
  return all.filter((t) => t.type === 'mark' && t.of === of && !t.deletedAt && t.day >= from && t.day <= end).length
}

export interface Entry { id: string; title: string; what: string; points: number; day: string; at: number }
/** Where every point came from, newest first. Deleting a finished task keeps its points. */
export function entries(items: Item[], all: Tend[]): Entry[] {
  const name = new Map(all.map((t) => [t.id, t])), out: Entry[] = []
  for (const t of all) {
    if (t.type !== 'mark' || t.deletedAt || !t.points) continue
    const of = name.get(t.of)
    out.push({ id: t.id, title: of && 'title' in of ? of.title : 'Something you did', what: of?.type === 'routine' ? 'Routine' : 'Habit', points: t.points, day: t.day, at: t.updatedAt })
  }
  for (const i of items) {
    if (i.kind !== 'task') continue
    const p = POINTS[i.size], add = (at: number, points: number, what: string) => { const day = localDay(new Date(at)); out.push({ id: `${i.id} ${what} ${at}`, title: i.title, what, points, day, at }) }
    const counts = (at: number | null): at is number => at !== null && localDay(new Date(at)) >= POINTS_FROM
    if (i.done && counts(i.doneAt)) add(i.doneAt, p, `Task, ${i.size}`)
    // Unticked on a later day: the old day keeps its line, and today shows why the number went down.
    if (i.undone && counts(i.undone.was)) { add(i.undone.was, p, `Task, ${i.size}`); add(i.undone.at, -p, 'Unticked') }
  }
  return out.sort((a, b) => b.day.localeCompare(a.day) || b.at - a.at)
}
export const total = (list: Entry[]) => list.reduce((n, e) => n + e.points, 0)
