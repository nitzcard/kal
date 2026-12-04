const pad = (n: number) => String(n).padStart(2, '0')

export const toKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

export const todayKey = () => toKey(new Date())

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

const locale = (lang: string) => (lang === 'he' ? 'he-IL' : 'en-GB')

export const formatLong = (key: string, lang: string) =>
  fromKey(key).toLocaleDateString(locale(lang), { weekday: 'long', day: 'numeric', month: 'long' })

export const formatShort = (key: string, lang: string) =>
  fromKey(key).toLocaleDateString(locale(lang), { day: 'numeric', month: 'short' })

export const formatDateTime = (iso: string, lang: string) =>
  new Date(iso).toLocaleString(locale(lang), { dateStyle: 'medium', timeStyle: 'short' })

export const formatWithYear = (key: string, lang: string) =>
  fromKey(key).toLocaleDateString(locale(lang), { day: 'numeric', month: 'short', year: 'numeric' })
