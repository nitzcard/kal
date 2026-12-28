import { dateKey } from '../schema'
import { todayKey } from './date'

/**
 * The diary's shown day survives a page reload in the same tab (a phone dropping the tab in the background, or the
 * reload after a deploy), so adding food to a past day and coming back doesn't jump to today. Only for the same today:
 * after midnight the diary opens on the new day.
 */
const KEY = 'kal-shown-day'

export function restoreShownDay(today = todayKey()): string {
  try {
    const v: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? 'null')
    if (v && typeof v === 'object' && 'date' in v && 'today' in v) {
      const { date, today: then } = v
      if (then === today && typeof date === 'string' && dateKey.safeParse(date).success && date <= today) return date
    }
  } catch {
    // unreadable: start on today
  }
  return today
}

export function keepShownDay(date: string, today = todayKey()) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ date, today }))
  } catch {
    // storage full or off: the day is only lost on a reload
  }
}
