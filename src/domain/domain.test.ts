import { describe, expect, it } from 'vitest'
import { dragged, lanes, minuteAt, turn } from './circle'
import { addDays, daysBetween, friendlyDay, mondayOf } from './dates'
import { dayLoad, isExam, newItem, nextRepeat, suggestMove } from './items'
import { parse } from './parse'

const now = new Date(2026, 11, 28, 10, 0) // Monday 28 December 2026, 10:00
const p = (s: string) => { const r = parse(s, now); return [r.kind, r.title, r.day, r.start, r.end] }

describe('plain sentences', () => {
  it.each([
    ['dentist Tuesday 5pm', ['event', 'Dentist', '2026-12-29', 1020, 1080]],
    ['gym tomorrow 7-8pm', ['event', 'Gym', '2026-12-29', 1140, 1200]],
    ['study MQ2 tema 4 on friday from 15:30 to 18:00', ['event', 'Study MQ2 tema 4', '2027-01-01', 930, 1080]],
    ['class 9:00-11:00', ['event', 'Class', '2026-12-29', 540, 660]],
    ['lunch at 2 for 90 min', ['event', 'Lunch', '2026-12-28', 840, 930]],
    ['call mum at 9am', ['event', 'Call mum', '2026-12-29', 540, 600]],
    ['class 11am-1pm', ['event', 'Class', '2026-12-28', 660, 780]],
    ['meeting 11-1pm', ['event', 'Meeting', '2026-12-28', 660, 780]],
    ['buy sunscreen', ['task', 'Buy sunscreen', null, null, null]],
    ['email professor by thursday', ['task', 'Email professor', '2026-12-31', null, null]],
    ['MQ2 exam 15 January', ['event', 'MQ2 exam', '2027-01-15', null, null]],
    ['Ana birthday 3/2', ['event', 'Ana birthday', '2027-02-03', null, null]],
    ['read pages 2-3', ['task', 'Read pages 2-3', null, null, null]],
    ['read 20 pages', ['task', 'Read 20 pages', null, null, null]],
    ['essay in 2 weeks', ['task', 'Essay', '2027-01-11', null, null]],
  ])('%s', (text, want) => expect(p(text)).toEqual(want))
  it('money, links, notes and repeats', () => {
    expect(parse('coffee 2,50€', now)).toMatchObject({ kind: 'expense', title: 'Coffee', cents: 250, currency: 'EUR', day: '2026-12-28' })
    expect(parse('taxi $12', now)).toMatchObject({ kind: 'expense', cents: 1200, currency: 'USD' })
    expect(parse('https://www.example.com/a?b=5pm', now)).toMatchObject({ kind: 'link', title: 'example.com', url: 'https://www.example.com/a?b=5pm', start: null })
    expect(parse('note: ask about friday 5pm', now)).toMatchObject({ kind: 'note', title: 'ask about friday 5pm', day: null })
    expect(parse('gym every monday 7pm', now)).toMatchObject({ repeat: 'weekly', day: '2027-01-04', start: 1140, area: 'gym' })
    expect(parse('flashcards every day', now)).toMatchObject({ repeat: 'daily', kind: 'task', day: '2026-12-28', area: 'study' })
  })
  it('sizes', () => expect(parse('big task essay tomorrow', now)).toMatchObject({ title: 'Essay', size: 'big', day: '2026-12-29' }))
  it('impossible dates are left in the text', () => expect(parse('thing 31 february', now)).toMatchObject({ day: null, title: 'Thing 31 february' }))
  it('never breaks on odd text', () => { for (const s of ['', ' ', '25pm', '99:99', '€', 'at', '5pm', '12-12', '((', '0pm', '24:30']) expect(() => parse(s, now)).not.toThrow() })
})
describe('dates', () => {
  it('crosses months, years and clock changes', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01'); expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2)
    expect(mondayOf('2027-01-03')).toBe('2026-12-28'); expect(friendlyDay('2026-12-29', '2026-12-28')).toBe('Tomorrow')
  })
  it('repeats', () => {
    expect(nextRepeat('2027-01-31', 'monthly')).toBe('2027-02-28'); expect(nextRepeat('2027-01-01', 'weekdays')).toBe('2027-01-04')
  })
})
describe('the circle', () => {
  it('knows the time under a finger', () => { expect(minuteAt(0, -1)).toBeCloseTo(0); expect(minuteAt(1, 0)).toBeCloseTo(360); expect(minuteAt(-1, 0)).toBeCloseTo(1080) })
  it('drags without leaving the day', () => {
    expect(dragged(540, 660, 37, 'move')).toEqual([570, 690]); expect(dragged(1380, 1440, 60, 'move')).toEqual([1380, 1440])
    expect(dragged(540, 660, 500, 'start')).toEqual([645, 660]); expect(dragged(540, 660, -500, 'end')).toEqual([540, 555]); expect(turn(1430, 10)).toBe(20)
  })
  it('shares the ring between overlapping things', () => {
    const t = (id: string, start: number, end: number) => newItem({ id, kind: 'event', title: id, start, end })
    const l = lanes([t('a', 540, 660), t('b', 600, 720), t('c', 660, 700), t('d', 800, 900)])
    expect([l.get('a'), l.get('b'), l.get('c'), l.get('d')]).toEqual([{ lane: 0, of: 2 }, { lane: 1, of: 2 }, { lane: 0, of: 2 }, { lane: 0, of: 1 }])
  })
})
describe('full days', () => {
  const day = '2026-12-28', task = (id: string, x = {}) => newItem({ id, kind: 'task', title: id, day, size: 'big', ...x })
  it('suggests moving tasks, never events or the top 3', () => {
    const items = [newItem({ id: 'e', kind: 'event', title: 'Class', day, start: 480, end: 900 }), task('top', { topDay: day }), task('move')]
    expect(dayLoad(items, day)).toBe(660)
    expect(suggestMove(items, day, 480)).toMatchObject({ to: '2026-12-29', over: 180, items: [{ id: 'move' }] })
    expect(suggestMove(items.slice(0, 1), day, 480)).toBeNull(); expect(suggestMove(items.slice(0, 2), day, 480)).toBeNull()
  })
  it('knows an exam from studying for it', () => {
    expect(isExam(newItem({ kind: 'event', title: 'Examen MQ2', day }))).toBe(true); expect(isExam(newItem({ kind: 'task', title: 'Study for exam', day }))).toBe(false)
  })
})
