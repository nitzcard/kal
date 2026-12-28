import { describe, expect, it } from 'vite-plus/test'
import { typicalPiece } from './pieceWeight'
import { amountSearch, parseAmountQuery, wantedGrams } from './amountQuery'

describe('parseAmountQuery', () => {
  it.each([
    ['2 כפות טחינה', 'טחינה', 2, 'tbsp'],
    ['כפית סוכר', 'סוכר', 1, 'tsp'],
    ['חצי כוס אורז', 'אורז', 0.5, 'cup'],
    ['חופן שקדים', 'שקדים', 1, 'handful'],
    ['150 גרם חזה עוף', 'חזה עוף', 150, 'g'],
    ['150g rice', 'rice', 150, 'g'],
    ['1,000 גרם אורז', 'אורז', 1000, 'g'],
    ['1,5 כוסות אורז', 'אורז', 1.5, 'cup'],
    ['2כפות שמן זית', 'שמן זית', 2, 'tbsp'],
    ['1/2 cup of oats', 'oats', 0.5, 'cup'],
    ['1½ כוסות חלב', 'חלב', 1.5, 'cup'],
    ['2 ביצים', 'ביצים', 2, null],
    ['10 apples', 'apples', 10, null],
    ['12 תפוחים', 'תפוחים', 12, null],
    ['10 gram apple', 'apple', 10, 'g'],
    ['10g chicken breast', 'chicken breast', 10, 'g'],
    ['10 g apples', 'apples', 10, 'g'],
    ['200 rice', 'rice', 200, null],
    ['two eggs', 'eggs', 2, null],
    ['טחינה 2 כפות', 'טחינה', 2, 'tbsp'],
    ['טחינה כפות 2', 'טחינה', 2, 'tbsp'],
    ['כפות 2 טחינה', 'טחינה', 2, 'tbsp'],
    ['סוכר כפית', 'סוכר', 1, 'tsp'],
    ['אורז חצי כוס', 'אורז', 0.5, 'cup'],
    ['עוף 150 גרם', 'עוף', 150, 'g'],
    ['עוף 150g', 'עוף', 150, 'g'],
    ['שמן זית 2 כפות גדושות', 'שמן זית', 2, 'tbsp'],
    ['2 כפות גדושות טחינה', 'טחינה', 2, 'tbsp'],
    ['2 כפות של טחינה', 'טחינה', 2, 'tbsp'],
    ['rice 2 cups', 'rice', 2, 'cup'],
    ['cups of rice', 'rice', 1, 'cup'],
    ['2 heaping tbsp peanut butter', 'peanut butter', 2, 'tbsp'],
    ['peanut butter ×2 tbsp', 'peanut butter', 2, 'tbsp'],
    ['ביצים שתיים', 'ביצים', 2, null],
    ['2 פרוסות חלה', 'חלה', 2, 'slice'],
    ['חלה 3 פרוסות', 'חלה', 3, 'slice'],
    ['פרוסת לחם', 'לחם', 1, 'slice'],
    ['3 יחידות במבה', 'במבה', 3, 'piece'],
  ])('%s', (q, term, count, unit) => {
    expect(parseAmountQuery(q)).toEqual({ term, want: { count, unit } })
  })

  it.each(['טחינה', 'a banana', '7290000000012', '2 כפות', 'apple pie', 'חלב 3', 'coffee cup holder 2024', 'Omega 3'])(
    'no amount in %s',
    (q) => {
      expect(parseAmountQuery(q)).toBeNull()
    },
  )
})

describe('wantedGrams', () => {
  const tahini = [
    { label: 'כפית', grams: 5 },
    { label: 'כף', grams: 18 },
  ]
  it("uses the food's own tablespoon", () => {
    expect(wantedGrams({ count: 2, unit: 'tbsp' }, tahini, 100, 'he')).toEqual({ grams: 36, portion: tahini[1] })
  })
  it('falls back to a typical one', () => {
    expect(wantedGrams({ count: 2, unit: 'cup' }, tahini, 100, 'he')).toEqual({
      grams: 480,
      portion: { label: 'כוס', grams: 240 },
    })
  })
  it('counts a bare number in the food portion, or as grams when large', () => {
    const egg = [{ label: 'ביצה', grams: 55 }]
    expect(wantedGrams({ count: 2, unit: null }, egg, 55, 'he')).toEqual({ grams: 110, portion: egg[0] })
    expect(wantedGrams({ count: 200, unit: null }, egg, 55, 'he')).toEqual({ grams: 200, portion: null })
    expect(wantedGrams({ count: 150, unit: 'g' }, [], 100, 'he')).toEqual({ grams: 150, portion: null })
  })

  it("counts slices in the food's own slice, else its first portion, else its serving", () => {
    const slice = { label: 'פרוסה', grams: 30 }
    expect(wantedGrams({ count: 2, unit: 'slice' }, [slice], 50, 'he')).toEqual({ grams: 60, portion: slice })
    expect(wantedGrams({ count: 2, unit: 'slice' }, [], 50, 'he')).toEqual({
      grams: 100,
      portion: { label: 'פרוסה', grams: 50 },
    })
  })

  it("counts pieces in the food's own unit, else a typical piece, never its spoon or serving", () => {
    const cashew = [{ label: 'יחידה', grams: 1.5 }]
    expect(wantedGrams({ count: 5, unit: null }, cashew, null, 'he')).toEqual({ grams: 7.5, portion: cashew[0] })
    expect(wantedGrams({ count: 5, unit: null }, [], 50, 'he', 1.5)).toEqual({
      grams: 7.5,
      portion: { label: 'יחידה', grams: 1.5 },
    })
    const spoons = [{ label: 'כף', grams: 15 }]
    expect(wantedGrams({ count: 5, unit: 'piece' }, spoons, null, 'he', 1.5)).toMatchObject({ grams: 7.5 })
  })

  it('leaves the grams open when the weight of one is unknown', () => {
    expect(wantedGrams({ count: 5, unit: null }, [], null, 'he')).toEqual({ grams: null, portion: null })
    expect(wantedGrams({ count: 3, unit: 'piece' }, [], null, 'en')).toEqual({ grams: null, portion: null })
  })
})

it('prefills ten apples using the listed unit before the medium apple estimate', () => {
  const want = amountSearch('10 apples', null).want!
  const piece = typicalPiece('Apple')
  expect(wantedGrams(want, [], null, 'en', piece).grams).toBe(1820)
  expect(wantedGrams(want, [{ label: 'unit', grams: 150 }], null, 'en', piece).grams).toBe(1500)
  expect(wantedGrams(parseAmountQuery('10 gram apple')!.want, [], null, 'en', piece).grams).toBe(10)
})

it.each(['10 apples', '10 תפוחים'])('offers both interpretations of %s', (query) => {
  expect(amountSearch(query, null)).toMatchObject({ selectable: true, want: { count: 10, unit: 'piece' } })
  expect(amountSearch(query, 'g').want).toEqual({ count: 10, unit: 'g' })
  expect(amountSearch(query, 'piece').want).toEqual({ count: 10, unit: 'piece' })
})

it.each(['one spoon of rice', 'one tablespoon rice', '1 table spoon rice', 'כף אחת של אורז', 'אורז כף'])(
  'uses the listed tablespoon for %s',
  (query) => {
    const { want, selectable, term } = amountSearch(query, 'g')
    expect(selectable).toBe(false)
    expect(['rice', 'אורז']).toContain(term)
    expect(want).toEqual({ count: 1, unit: 'tbsp' })
    expect(wantedGrams(want!, [{ label: 'level tbsp', grams: 18 }], null, 'en').grams).toBe(18)
    expect(wantedGrams(want!, [], null, 'he').grams).toBe(15)
  },
)

it.each(['one tea spoon sugar', 'כפית אחת סוכר'])('keeps teaspoons separate for %s', (query) => {
  expect(amountSearch(query, null).want).toEqual({ count: 1, unit: 'tsp' })
})

it.each(['10 גרמים תפוחים', '10g apples'])('respects explicit grams for %s', (query) => {
  expect(amountSearch(query, 'piece')).toMatchObject({ selectable: false, want: { count: 10, unit: 'g' } })
})

it.each([
  ['10 apples', 'apples 10'],
  ['10 תפוחים', 'תפוחים 10'],
  ['150 chicken breast', 'chicken breast 150'],
  ['1.5 בננות', 'בננות 1.5'],
  ['1/2 apple', 'apple 1/2'],
  ['½ תפוח', 'תפוח ½'],
  ['10g apple', 'apple 10g'],
  ['10 גרם חזה עוף', 'חזה עוף 10 גרם'],
  ['one spoon of rice', 'rice one spoon'],
  ['כף אחת טחינה', 'טחינה כף אחת'],
])('searches identically for %s and %s', (before, after) => {
  for (const choice of [null, 'piece', 'g'] as const) {
    const expected = amountSearch(before, choice)
    expect(expected.want).toBeDefined()
    expect(amountSearch(after, choice)).toEqual(expected)
  }
})

it.each(['spoon of soy', 'soy spoon', 'a spoonful of soy', 'סויה כף', 'סויה כף גדושה'])(
  'starts %s on one tablespoon',
  (q) => {
    const { want, term } = amountSearch(q, null)
    expect(term).toBe(q.includes('soy') ? 'soy' : 'סויה')
    expect(want).toEqual({ unit: 'tbsp', count: 1 })
    expect(wantedGrams(want!, [], null, 'en')).toEqual({ grams: 15, portion: { label: 'tbsp', grams: 15 } })
  },
)
