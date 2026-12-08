import { describe, expect, it } from 'vitest'
import { dayWords, readTypedDate, readingApplies } from './typedDates'
import { fmtDate } from './ui'

// Task 0112: dates typed in the Records search box. "Today" is fixed: Tuesday 8 December 2026.
const today = new Date(2026, 11, 8)
const fields = [{ key: 'closing_date', label: 'Closing date' }, { key: 'signed_on', label: 'Signed on' }]
const read = (text: string) => readTypedDate(text, fields, today)

describe('typed dates (task 0112)', () => {
  it('a source date field with a range, as the board shows it', () => {
    const r = read('closing date 11/01 to 11/30')!
    expect(r.target).toEqual({ kind: 'field', key: 'closing_date', label: 'Closing date' })
    expect([r.from, r.to]).toEqual(['2026-11-01', '2026-11-30'])
    expect(r.words).toBe('Closing date 1 Nov 2026 – 30 Nov 2026')
    expect(r.ambiguous).toBe(false)
  })

  it('other range separators and years', () => {
    expect(read('Closing date: 11/01/2025 - 11/30/2025')).toMatchObject({ from: '2025-11-01', to: '2025-11-30' })
    expect(read('signed on 1/5/26 until 2/1/26')).toMatchObject({ from: '2026-01-05', to: '2026-02-01', target: { key: 'signed_on' } })
    expect(read('received 11/01 through 11/15')).toMatchObject({ from: '2026-11-01', to: '2026-11-15', target: { kind: 'received' } })
  })

  it('last N days ends today, as the Last 30 days quick range does', () => {
    expect(read('last 30 days')).toMatchObject({ from: '2026-11-09', to: '2026-12-08', target: { kind: 'received' } })
    expect(read('last updated last 7 days')).toMatchObject({ from: '2026-12-02', to: '2026-12-08', target: { kind: 'updated', label: 'Last updated' } })
    expect(read('updated last 1 day')).toMatchObject({ from: '2026-12-08', to: '2026-12-08' })
    expect(read('last 0 days')).toBeNull()
    expect(read('last 400 days')).toBeNull()
  })

  it('a month name is the whole month of the current year unless a year is typed', () => {
    expect(read('November')).toMatchObject({ from: '2026-11-01', to: '2026-11-30', ambiguous: true, words: 'Received 1 Nov 2026 – 30 Nov 2026' })
    expect(read('feb 2028')).toMatchObject({ from: '2028-02-01', to: '2028-02-29', ambiguous: false })
    expect(read('closing date sept')).toMatchObject({ from: '2026-09-01', to: '2026-09-30', ambiguous: false })
  })

  it('since a day runs to today; since a day still to come is not a date', () => {
    expect(read('since 11/01')).toMatchObject({ from: '2026-11-01', to: '2026-12-08' })
    expect(read('since 12/31')).toBeNull()
  })

  it('a single day, today and yesterday, this month', () => {
    expect(read('closing date 11/14')).toMatchObject({ from: '2026-11-14', to: '2026-11-14', words: 'Closing date 14 Nov 2026' })
    expect(read('today')).toMatchObject({ from: '2026-12-08', to: '2026-12-08' })
    expect(read('received yesterday')).toMatchObject({ from: '2026-12-07', to: '2026-12-07' })
    expect(read('this month')).toMatchObject({ from: '2026-12-01', to: '2026-12-08' })
  })

  it('a range that would run backwards is not read as a date (no year means this year)', () => {
    expect(read('12/15 to 01/10')).toBeNull()
    expect(read('closing date 11/30 to 11/01')).toBeNull()
    expect(read('12/15/2025 to 01/10/2026')).toMatchObject({ from: '2025-12-15', to: '2026-01-10' })
  })

  it('an impossible day is not a date', () => {
    expect(read('02/31')).toBeNull()
    expect(read('closing date 13/01')).toBeNull()
    expect(read('02/29/2027')).toBeNull()
    expect(read('02/29/2028')).toMatchObject({ from: '2028-02-29' })
  })

  it('with no field named the date is Received; a field named alone, or words, are not a date', () => {
    expect(read('11/01 to 11/30')?.target).toEqual({ kind: 'received', label: 'Received' })
    expect(read('closing date')).toBeNull()
    expect(read('received')).toBeNull()
    expect(read('turner')).toBeNull()
    expect(read('closing date turner')).toBeNull()
    expect(read('300000000006')).toBeNull()
    expect(read('')).toBeNull()
    // A label that is only the start of a word is not that field ("closing dates").
    expect(read('closing dates 11/01')).toBeNull()
    // Without the source's own date fields, their names mean nothing.
    expect(readTypedDate('closing date 11/01', [], today)).toBeNull()
  })

  it('the longest label wins (Last updated over a field called Last)', () => {
    const r = readTypedDate('last updated 11/02', [{ key: 'last', label: 'Last' }], today)
    expect(r?.target.kind).toBe('updated')
  })

  it('a range on a source date field is read but cannot be applied (the server matches one day)', () => {
    expect(readingApplies(read('closing date 11/01 to 11/30')!)).toBe(false)
    expect(readingApplies(read('closing date 11/14')!)).toBe(true)
    expect(readingApplies(read('last 30 days')!)).toBe(true)
  })

  it('days are worded as fmtDate words them', () => {
    expect(dayWords('2026-11-01')).toBe(fmtDate('2026-11-01'))
    expect(dayWords('2025-09-30')).toBe(fmtDate('2025-09-30'))
  })
})
