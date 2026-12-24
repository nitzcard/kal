const pad = (n: number) => String(n).padStart(2, '0')

export const toKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

export const todayKey = () => toKey(new Date())

/** The server's "today" for callers that send none: the owner's time zone, not UTC (UTC is still yesterday in Israel after midnight). */
export const HOME_TIME_ZONE = 'Asia/Jerusalem'

/** Today's date key in a time zone (en-CA formats as YYYY-MM-DD). */
export const todayIn = (timeZone: string, now = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)

/** Parse a date key at local noon so DST shifts never change the day. */
export const fromKey = (key: string) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key)
  if (!match) throw new RangeError(`Invalid date key: ${key}`)
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12)
}

export const addDays = (key: string, n: number) => {
  const d = fromKey(key)
  d.setDate(d.getDate() + n)
  return toKey(d)
}

export const daysBetween = (a: string, b: string) =>
  Math.round((fromKey(b).getTime() - fromKey(a).getTime()) / 86_400_000)

export const rangeKeys = (from: string, to: string) => {
  const out: string[] = []
  for (let k = from; k <= to; k = addDays(k, 1)) out.push(k)
  return out
}

/** Where a chart starts: the first day with data if that is later than `from`, but showing at least `minDays` days up to `to`. */
export const chartStart = (from: string, firstData: string | undefined, to: string, minDays = 7) => {
  if (!firstData || firstData <= from) return from
  const floor = addDays(to, -(minDays - 1))
  return firstData < floor ? firstData : floor < from ? from : floor
}

const locale = (lang: string) => (lang === 'he' ? 'he-IL' : 'en-GB')

export const formatLong = (key: string, lang: string) =>
  fromKey(key).toLocaleDateString(locale(lang), { weekday: 'long', day: 'numeric', month: 'long' })

export const formatShort = (key: string, lang: string) =>
  fromKey(key).toLocaleDateString(locale(lang), { day: 'numeric', month: 'short' })

/** The weekday with the short date, for a chart's tap label. */
export const formatWeekdayShort = (key: string, lang: string) =>
  fromKey(key).toLocaleDateString(locale(lang), { weekday: 'short', day: 'numeric', month: 'short' })

export const formatDateTime = (iso: string, lang: string) =>
  new Date(iso).toLocaleString(locale(lang), { dateStyle: 'medium', timeStyle: 'short' })

export const formatWithYear = (key: string, lang: string) =>
  fromKey(key).toLocaleDateString(locale(lang), { day: 'numeric', month: 'short', year: 'numeric' })
