import type { Lang } from '../types'

/**
 * Which way a text field runs. In Hebrew, right to left as soon as there is any Hebrew, and while there are only
 * digits ("200", "5% ") too, so the cursor doesn't jump across the field when a number comes first; a Latin-only
 * name stays left to right.
 */
export function textDir(value: string, lang: Lang): 'rtl' | 'ltr' | 'auto' {
  if (lang !== 'he') return /\p{L}/u.test(value) ? 'auto' : 'ltr'
  return /\p{Script=Hebrew}/u.test(value) || !/\p{L}/u.test(value) ? 'rtl' : 'ltr'
}
