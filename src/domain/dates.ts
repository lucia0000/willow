/** Days are written YYYY-MM-DD in local time; times are minutes after midnight. */
const pad = (n: number) => String(n).padStart(2, '0')
export const localDay = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const isDay = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && localDay(toDate(s)) === s
export function toDate(day: string) {
  const [y = 1970, m = 1, d = 1] = day.split('-').map(Number)
  return new Date(y, m - 1, d, 12) // noon, so clock changes never shift the day
}
export function addDays(day: string, n: number) {
  const d = toDate(day)
  d.setDate(d.getDate() + n)
  return localDay(d)
}
export const daysBetween = (a: string, b: string) => Math.round((toDate(b).getTime() - toDate(a).getTime()) / 86_400_000)
/** 0 is Monday. */
export const weekday = (day: string) => (toDate(day).getDay() + 6) % 7
export const mondayOf = (day: string) => addDays(day, -weekday(day))
export const minutesNow = (d = new Date()) => d.getHours() * 60 + d.getMinutes()
export const clock = (min: number) => `${Math.floor((min % 1440) / 60)}:${pad(min % 60)}`
export function parseClock(s: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s)
  if (!m) return null
  const v = Number(m[1]) * 60 + Number(m[2])
  return Number(m[1]) < 24 && Number(m[2]) < 60 ? v : null
}
export const inputClock = (min: number) => `${pad(Math.floor((min % 1440) / 60))}:${pad(min % 60)}`
export function length(min: number) {
  const h = Math.floor(min / 60), m = min % 60
  return h ? (m ? `${h} h ${m}` : `${h} h`) : `${m} min`
}
export const longDay = (day: string) => toDate(day).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
export function friendlyDay(day: string, today = localDay()) {
  const n = daysBetween(today, day)
  return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : longDay(day)
}
