import { describe, expect, it } from 'vite-plus/test'
import { countedIn, countedText, unitForms } from './countedAmount'

describe('countedIn', () => {
  it.each([
    ['3 פרוסות', { count: 3, one: 'פרוסה', many: 'פרוסות' }],
    ['1 בננה (120 ג׳)', { count: 1, one: 'בננה', many: 'בננות', grams: 120 }],
    ['6 יחידות בינוניות (כ-180 גרם)', { count: 6, one: 'יחידה בינונית', many: 'יחידות בינוניות', grams: 180 }],
    ['1 × 4 כפות גדושות', { count: 4, one: 'כף גדושה', many: 'כפות גדושות' }],
    ['2 slices', { count: 2, one: 'slice', many: 'slices' }],
    ['1 tub (250 g)', { count: 1, one: 'tub', many: 'tubs', grams: 250 }],
  ])('%s', (amount, want) => {
    expect(countedIn(amount)).toEqual(want)
  })

  it.each(['120 ג׳', '250 g', '30 גרם, כרוטב', 'גמבה בינונית אחת', '', undefined])('no unit in %s', (amount) => {
    expect(countedIn(amount)).toBeNull()
  })
})

describe('unitForms and countedText', () => {
  const n = String
  it('says one slice and several slices', () => {
    const slice = unitForms('פרוסות', 3)
    expect(countedText(1, slice, n)).toBe('1 פרוסה')
    expect(countedText(2, slice, n)).toBe('2 פרוסות')
  })
  it('turns only the last English word, and leaves a unit with a comma alone', () => {
    expect(unitForms('medium unit', 1)).toEqual({ one: 'medium unit', many: 'medium units' })
    expect(unitForms('small, whole', 1)).toEqual({ one: 'small, whole', many: 'small, whole' })
  })
})
