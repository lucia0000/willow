import { addDays, localDay, minutesNow, toDate, weekday } from './dates'
import type { Area, Kind, Repeat, Size } from './items'

export interface Parsed {
  kind: Kind; title: string; area: Area; day: string | null; start: number | null; end: number | null
  size: Size; repeat: Repeat | null; cents: number | null; currency: 'EUR' | 'USD' | null; url: string | null
}
const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const AREA_WORDS: [Area, RegExp][] = [
  ['gym', /\b(gym|workout|run|running|pilates|yoga|swim|training)\b/i],
  ['class', /\b(class|lecture|seminar|clase|pr[aá]cticas?|hospital)\b/i],
  ['read', /\b(read|reading|book club)\b/i],
  ['free', /\b(free time|rest|nap|break)\b/i],
  ['study', /\b(study|exam|examen|revise|review|flashcards|cards|tema|anki|MQ\d)\b/i],
]

/** Turns a plain sentence into something Willow can save. Only fills what it is sure about. */
export function parse(text: string, now = new Date()): Parsed {
  const today = localDay(now)
  let s = ` ${text.trim().replace(/\s+/g, ' ')} `
  let kind: Kind | null = null, day: string | null = null, start: number | null = null, end: number | null = null
  let repeat: Repeat | null = null, cents: number | null = null, currency: 'EUR' | 'USD' | null = null, url: string | null = null, size: Size = 'medium'
  const take = (re: RegExp, f: (m: RegExpExecArray) => boolean | void) => {
    const m = re.exec(s)
    if (m && f(m) !== false) { s = `${s.slice(0, m.index)} ${s.slice(m.index + m[0].length)}`; return true }
    return false
  }
  take(/^\s*(task|event|note|expense|idea|link)\s*:\s*/i, (m) => { kind = m[1]!.toLowerCase() as Kind })
  take(/\bhttps?:\/\/\S+/i, (m) => { url = m[0].replace(/[).,]+$/, '') })
  if (kind === 'note' || kind === 'idea' || url) {
    const title = s.trim()
    return { kind: kind ?? 'link', title: title || (url ? hostOf(url) : text.trim()), area: 'other', day: null, start: null, end: null, size, repeat: null, cents: null, currency: null, url }
  }
  const money = (n: string) => Math.round(Number(n.replace(',', '.')) * 100)
  const sign = (c: string): 'EUR' | 'USD' => (/\$|usd|dollar/i.test(c) ? 'USD' : 'EUR')
  if (!take(/([€$])\s?(\d+(?:[.,]\d{1,2})?)(?!\d)/, (m) => { currency = sign(m[1]!); cents = money(m[2]!) }))
    take(/\b(\d+(?:[.,]\d{1,2})?)\s?(€|\$|euros?\b|eur\b|dollars?\b|usd\b)/i, (m) => { currency = sign(m[2]!); cents = money(m[1]!) })

  take(/\b(small|quick|big)\s+task\b:?|\((small|medium|big)\)/i, (m) => { const w = (m[1] ?? m[2])!.toLowerCase(); size = w === 'big' ? 'big' : w === 'medium' ? 'medium' : 'small' })
  take(/\bevery\s?day\b|\bdaily\b/i, () => { repeat = 'daily'; day = today })
  take(/\b(every weekday|on weekdays)\b/i, () => { repeat = 'weekdays'; day = weekday(today) > 4 ? addDays(today, 7 - weekday(today)) : today })
  take(new RegExp(`\\bevery (${DAYS.join('|')})\\b`, 'i'), (m) => { repeat = 'weekly'; day = nextWeekday(today, DAYS.indexOf(m[1]!.toLowerCase())) })
  take(/\b(every week|weekly)\b/i, () => { repeat = 'weekly'; day ??= today })
  take(/\b(every month|monthly)\b/i, () => { repeat = 'monthly'; day ??= today })

  // Length and times
  let lasts: number | null = null
  take(/\bfor (\d+(?:[.,]\d+)?)\s?(hours?|hrs?|h|minutes?|mins?|min|m)\b/i, (m) => { const n = Number(m[1]!.replace(',', '.')); lasts = Math.round(/^h/i.test(m[2]!) ? n * 60 : n) })
  const hour = (h: string, m: string | undefined, half: string | undefined) => {
    let n = Number(h); const mins = Number(m ?? 0)
    if (n > 24 || mins > 59 || (half && (n > 12 || n === 0))) return null
    if (half) n = (n % 12) + (/^p/i.test(half) ? 12 : 0)
    return n * 60 + mins
  }
  const T = '(\\d{1,2})(?:[:.](\\d{2}))?\\s?(am|pm)?'
  take(new RegExp(`\\b(?:from |at )?${T}\\s?(?:-|–|to|until)\\s?${T}(?![\\d/])`, 'i'), (m) => {
    if (!(m[2] || m[3] || m[5] || m[6] || /^(from|at)/i.test(m[0].trim()))) return false // "2-3 pages" is not a time
    let a = hour(m[1]!, m[2], m[3] ?? (m[6] && Number(m[1]) <= Number(m[4]) ? m[6] : undefined)); const b = hour(m[4]!, m[5], m[6])
    if (a === null || b === null) return false
    if (m[6] && !m[3] && a > b) a -= 720
    if (b <= a) return false
    start = a; end = b
  })
  if (start === null)
    take(/\bat noon\b|\bnoon\b/i, () => { start = 720 }) ||
    take(/(?:\bat |@\s?)(\d{1,2})(?:[:.](\d{2}))?\s?(am|pm)?\b/i, (m) => { const v = hour(m[1]!, m[2], m[3]); if (v === null) return false; start = !m[3] && !m[2] && v < 480 ? v + 720 : v }) ||
    take(/\b(\d{1,2})(?:[:.](\d{2}))?\s?(am|pm)\b/i, (m) => { const v = hour(m[1]!, m[2], m[3]); if (v === null) return false; start = v }) ||
    take(/\b(\d{1,2}):(\d{2})\b/, (m) => { const v = hour(m[1]!, m[2], undefined); if (v === null) return false; start = v })

  // Day
  take(/\b(today|tonight)\b/i, () => { day = today }) ||
    take(/\bday after tomorrow\b/i, () => { day = addDays(today, 2) }) ||
    take(/\b(tomorrow|tmrw)\b/i, () => { day = addDays(today, 1) }) ||
    take(/\bin (\d{1,3}) (days?|weeks?)\b/i, (m) => { day = addDays(today, Number(m[1]) * (/^w/i.test(m[2]!) ? 7 : 1)) }) ||
    take(/\bnext week\b/i, () => { day = addDays(today, 7 - weekday(today)) }) ||
    take(new RegExp(`\\b(?:on |by )?(next )?(${DAYS.join('|')}|mon|tue|tues|wed|thu|thurs|fri|sat|sun)\\b`, 'i'), (m) => {
      const n = DAYS.findIndex((d) => d.startsWith(m[2]!.toLowerCase().slice(0, 3)))
      day = nextWeekday(today, n)
      if (m[1] && weekday(today) < n) day = addDays(day, 7) // "next Friday" said on a Monday means the week after
    }) ||
    take(new RegExp(`\\b(?:on |by )?(\\d{1,2})(?:st|nd|rd|th)?(?: of)? (${MONTHS.join('|')})[a-z]*\\b`, 'i'), (m) => (day = dated(today, Number(m[1]), MONTHS.indexOf(m[2]!.toLowerCase()) + 1)) !== null) ||
    take(new RegExp(`\\b(?:on |by )?(${MONTHS.join('|')})[a-z]* (\\d{1,2})(?:st|nd|rd|th)?\\b`, 'i'), (m) => (day = dated(today, Number(m[2]), MONTHS.indexOf(m[1]!.toLowerCase()) + 1)) !== null) ||
    take(/\b(?:on |by )?(\d{1,2})\/(\d{1,2})(?:\/\d{2,4})?\b/, (m) => (day = dated(today, Number(m[1]), Number(m[2]))) !== null)

  if (start !== null) {
    end ??= Math.min(1440, start + (lasts ?? 60))
    day ??= start <= minutesNow(now) ? addDays(today, 1) : today
    if (end <= start) end = null, start = null
  }
  const title = s.replace(/\s+/g, ' ').replace(/^[\s,.-]+|[\s,-]+$/g, '').replace(/\s(on|at|by|for)$/i, '').trim() || text.trim()
  const area = AREA_WORDS.find(([, re]) => re.test(title))?.[0] ?? 'other'
  const guess: Kind = cents !== null ? 'expense' : start !== null || (day !== null && /\b(birthday|exam|examen|concert|party|appointment)\b/i.test(title)) ? 'event' : 'task'
  kind ??= guess
  if (kind === 'expense') day ??= today
  return { kind, title: title.charAt(0).toUpperCase() + title.slice(1), area, day, start, end, size, repeat, cents, currency, url }
}
const hostOf = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, '') } catch { return u } }
/** The coming one; the same weekday means a week from now. */
const nextWeekday = (today: string, n: number) => addDays(today, ((n - weekday(today) + 6) % 7) + 1)
function dated(today: string, d: number, m: number): string | null {
  const y = toDate(today).getFullYear()
  for (const year of [y, y + 1]) {
    const v = new Date(year, m - 1, d, 12)
    if (v.getMonth() !== m - 1 || v.getDate() !== d) return null
    if (localDay(v) >= today) return localDay(v)
  }
  return null
}
