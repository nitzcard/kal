import { describe, expect, it } from 'vite-plus/test'
import { isKeyboardOpen } from './keyboard'

describe('isKeyboardOpen', () => {
  it('needs both a focused text field and a much shorter screen', () => {
    expect(isKeyboardOpen(400, 800, true)).toBe(true)
    expect(isKeyboardOpen(800, 800, true)).toBe(false) // sign-in focuses a field with no keyboard up
    expect(isKeyboardOpen(400, 800, false)).toBe(false)
    expect(isKeyboardOpen(700, 800, true)).toBe(false) // the browser's address bar hiding
  })
})
