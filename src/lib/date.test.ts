import { describe, expect, it } from 'vite-plus/test'
import { addDays, chartStart, daysBetween, fromKey, rangeKeys, todayIn, toKey } from './date'

describe('date keys', () => {
  it('round-trips a key', () => {
    expect(toKey(fromKey('2026-03-29'))).toBe('2026-03-29')
  })

  it('rejects malformed keys instead of producing Invalid Date', () => {
    expect(() => fromKey('2026-3-1')).toThrow(RangeError)
    expect(() => fromKey('')).toThrow(RangeError)
  })

  it('adds days across month, year and DST boundaries', () => {
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
    // Israel / EU DST changes in late March and October
    expect(addDays('2026-03-27', 3)).toBe('2026-03-30')
    expect(addDays('2026-10-24', 2)).toBe('2026-10-26')
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31')
  })

  it('counts whole days between keys, even across DST', () => {
    expect(daysBetween('2026-03-20', '2026-04-03')).toBe(14)
    expect(daysBetween('2026-04-03', '2026-03-20')).toBe(-14)
  })

  it('builds inclusive ranges', () => {
    expect(rangeKeys('2026-02-27', '2026-03-02')).toEqual(['2026-02-27', '2026-02-28', '2026-03-01', '2026-03-02'])
    expect(rangeKeys('2026-03-02', '2026-03-01')).toEqual([])
  })

  it('starts a chart at the first day with data, keeping at least a week', () => {
    expect(chartStart('2026-11-16', '2026-12-03', '2026-12-15')).toBe('2026-12-03')
    expect(chartStart('2026-11-16', '2026-12-14', '2026-12-15')).toBe('2026-12-09')
    expect(chartStart('2026-12-12', '2026-12-14', '2026-12-15')).toBe('2026-12-12')
    expect(chartStart('2026-11-16', '2026-11-01', '2026-12-15')).toBe('2026-11-16')
    expect(chartStart('2026-11-16', undefined, '2026-12-15')).toBe('2026-11-16')
  })

  it('takes today in a time zone, not UTC', () => {
    const night = new Date('2026-12-01T22:30:00Z')
    expect(todayIn('Asia/Jerusalem', night)).toBe('2026-12-02')
    expect(todayIn('UTC', night)).toBe('2026-12-01')
  })
})
