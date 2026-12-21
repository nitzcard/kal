import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { mapFood, mapPortions, rank, searchTzameret, type TzFood } from './tzameret'

const food = (name: string): TzFood => ({ id: name, name, kcal: 100, protein: 0, carbs: 0, fat: 0, fiber: 0 })

describe('mapFood', () => {
  const raw = {
    Code: 1640,
    shmmitzrach: 'סלט חומוס ביתי',
    english_name: 'Salad, humus,  homemade',
    food_energy: '269',
    protein: 7.9,
    total_fat: 19,
    carbohydrates: 14.3,
    total_dietary_fiber: null,
  }

  it('maps per-100 g values and picks the name by language', () => {
    expect(mapFood(raw, 'en')).toEqual({
      id: '1640',
      name: 'Salad, humus, homemade',
      kcal: 269,
      protein: 7.9,
      carbs: 14.3,
      fat: 19,
      fiber: undefined,
    })
    expect(mapFood({ ...raw, total_dietary_fiber: 0 }, 'en')?.fiber).toBe(0)
    expect(mapFood(raw, 'he')?.name).toBe('סלט חומוס ביתי')
  })

  it('falls back to the other name and drops records without energy', () => {
    expect(mapFood({ ...raw, english_name: '' }, 'en')?.name).toBe('סלט חומוס ביתי')
    expect(mapFood({ ...raw, food_energy: null }, 'en')).toBeNull()
    expect(mapFood('x', 'en')).toBeNull()
    // Water really has 0.
    const water = { ...raw, food_energy: 0, protein: 0, total_fat: 0, carbohydrates: 0 }
    expect(mapFood(water, 'en')?.kcal).toBe(0)
  })
})

describe('rank', () => {
  it('puts foods named after the term first, shorter names before longer', () => {
    const names = rank(
      [food('Cholent, beef with egg'), food('Egg, whole, boiled'), food('Egg'), food('Egg, raw'), food('Eggplant')],
      'egg',
    ).map((f) => f.name)
    expect(names).toEqual(['Egg', 'Egg, raw', 'Egg, whole, boiled', 'Eggplant', 'Cholent, beef with egg'])
  })
})

describe('searchTzameret', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('queries data.gov.il with Tzameret spellings and skips barcodes', async () => {
    const fetchMock = vi.fn<(url: string) => Promise<Response>>(async () =>
      Response.json({ result: { records: [{ Code: 1, english_name: 'Humus', food_energy: 200 }] } }),
    )
    vi.stubGlobal('fetch', fetchMock)
    const rows = await searchTzameret('Hummus!', 'en')
    expect(rows.map((r) => r.name)).toEqual(['Humus'])
    const url = new URL(String(fetchMock.mock.calls[0]?.[0]))
    expect(url.host).toBe('data.gov.il')
    expect(url.searchParams.get('q')).toBe('humus:*')
    expect(await searchTzameret('7290000066318', 'en')).toEqual([])
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

describe('mapPortions', () => {
  it('names portions in unit order and drops grams, kilograms and unknown units', () => {
    const rows = [
      { mmitzrach: '1640', mida: '400', mishkal: '12' },
      { mmitzrach: '1640', mida: '300', mishkal: '38' },
      { mmitzrach: '1640', mida: '700', mishkal: '1' },
      { mmitzrach: '1640', mida: '2000', mishkal: '1000' },
      { mmitzrach: '1640', mida: '9999', mishkal: '5' },
      { mmitzrach: '1640', mida: '1226', mishkal: '0' },
    ]
    expect(mapPortions(rows, 'en')).toEqual([
      { label: 'tbsp', grams: 38 },
      { label: 'tsp', grams: 12 },
    ])
    expect(mapPortions(rows, 'he')[0]?.label).toBe('כף')
  })

  it('adds the missing spoon: 1 tbsp = 3 tsp', () => {
    expect(mapPortions([{ mida: '300', mishkal: '15' }], 'en')).toEqual([
      { label: 'tbsp', grams: 15 },
      { label: 'tsp', grams: 5 },
    ])
    expect(mapPortions([{ mida: '401', mishkal: '4' }], 'en')).toEqual([
      { label: 'tbsp', grams: 12 },
      { label: 'level tsp', grams: 4 },
    ])
  })

  it('finds Hebrew everyday names and splits words at a geresh', async () => {
    const fetchMock = vi.fn<(url: string) => Promise<Response>>(async () => Response.json({ result: { records: [] } }))
    vi.stubGlobal('fetch', fetchMock)
    const q = (i: number) => new URL(String(fetchMock.mock.calls[i]?.[0])).searchParams.get('q')
    await searchTzameret('גמבה', 'he')
    expect(q(0)).toBe('פלפל:* & אדום:*')
    await searchTzameret("צ'יפס", 'he')
    expect(q(1)).toBe('צ:* & יפס:*')
  })
})
