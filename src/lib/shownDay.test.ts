import { beforeEach, describe, expect, it } from 'vite-plus/test'
import { keepShownDay, restoreShownDay } from './shownDay'

describe('shown day', () => {
  beforeEach(() => sessionStorage.clear())

  it('comes back after a reload on the same today', () => {
    keepShownDay('2026-12-10', '2026-12-13')
    expect(restoreShownDay('2026-12-13')).toBe('2026-12-10')
  })

  it('starts on today after midnight, with nothing kept, or with junk', () => {
    expect(restoreShownDay('2026-12-13')).toBe('2026-12-13')
    keepShownDay('2026-12-10', '2026-12-13')
    expect(restoreShownDay('2026-12-14')).toBe('2026-12-14')
    sessionStorage.setItem('kal-shown-day', '{bad')
    expect(restoreShownDay('2026-12-13')).toBe('2026-12-13')
  })
})
