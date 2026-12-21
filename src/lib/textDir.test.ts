import { expect, it } from 'vite-plus/test'
import { textDir } from './textDir'

it.each([
  ['', 'he', 'rtl'],
  ['200', 'he', 'rtl'],
  ['200 גרם', 'he', 'rtl'],
  ['150g עוף', 'he', 'rtl'],
  ['Coca Cola', 'he', 'ltr'],
  ['200', 'en', 'ltr'],
  ['חומוס', 'en', 'auto'],
] as const)('%s in %s runs %s', (value, lang, dir) => {
  expect(textDir(value, lang)).toBe(dir)
})
