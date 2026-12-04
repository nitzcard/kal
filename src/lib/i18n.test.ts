import { describe, expect, it } from 'vite-plus/test'
import { translate } from './i18n'

describe('translate plurals', () => {
  it('picks English one/other', () => {
    expect(translate('en', 'aiAddSelected', { n: 1 })).toBe('Add 1 item')
    expect(translate('en', 'aiAddSelected', { n: 3 })).toBe('Add 3 items')
    expect(translate('en', 'aiAddSelected', { n: 0 })).toBe('Add 0 items')
  })

  it('uses the Hebrew dual and falls back to other', () => {
    expect(translate('he', 'countEntries', { n: 1 })).toBe('רשומה אחת')
    expect(translate('he', 'countEntries', { n: 2 })).toBe('שתי רשומות')
    expect(translate('he', 'countEntries', { n: 5 })).toBe('5 רשומות')
    expect(translate('he', 'countEntries', { n: 20 })).toBe('20 רשומות')
  })

  it('composes counted phrases into a message', () => {
    const msg = translate('en', 'importConfirm', {
      e: translate('en', 'countEntries', { n: 1 }),
      w: translate('en', 'countWeighIns', { n: 4 }),
    })
    expect(msg).toContain('(1 entry, 4 weigh-ins)')
  })

  it('leaves plain strings untouched', () => {
    expect(translate('en', 'aiUsing', { provider: 'Claude' })).toBe('Using Claude')
  })
})
