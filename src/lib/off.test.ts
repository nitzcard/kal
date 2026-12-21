import { describe, expect, it, vi } from 'vite-plus/test'
import { mapProduct, searchOff } from './off'

describe('mapProduct', () => {
  it('maps per-100 g nutriments and the first brand', () => {
    const p = mapProduct(
      {
        code: '729',
        product_name: 'Hummus',
        brands: 'Sabra, Other',
        serving_quantity: '50',
        nutriments: {
          'energy-kcal_100g': 250,
          proteins_100g: '7',
          carbohydrates_100g: 14,
          fat_100g: 18,
          fiber_100g: 6,
        },
      },
      'en',
    )
    expect(p).toEqual({
      id: '729',
      name: 'Hummus',
      brand: 'Sabra',
      kcal: 250,
      protein: 7,
      carbs: 14,
      fat: 18,
      fiber: 6,
      serving: 50,
    })
  })

  it('keeps a product that lists 0 calories, but not one with no energy or a 0 beside real macros', () => {
    const p = (nutriments: object) => mapProduct({ product_name: 'Cola zero', nutriments }, 'en')
    expect(p({ 'energy-kcal_100g': 0, carbohydrates_100g: 0 })?.kcal).toBe(0)
    expect(p({})).toBeNull()
    expect(p({ 'energy-kcal_100g': 0, carbohydrates_100g: 30 })).toBeNull()
  })

  it('converts kJ when kcal is missing and prefers the Hebrew name', () => {
    const p = mapProduct({ product_name: 'Bamba', product_name_he: 'במבה', nutriments: { energy_100g: 2092 } }, 'he')
    expect(p?.name).toBe('במבה')
    expect(p?.kcal).toBeCloseTo(500)
  })

  it('rejects products without a name or energy', () => {
    expect(mapProduct({ product_name: 'X', nutriments: {} }, 'en')).toBeNull()
    // No fiber listed stays unknown instead of a real 0.
    expect(mapProduct({ product_name: 'X', nutriments: { 'energy-kcal_100g': 100 } }, 'en')?.fiber).toBeUndefined()
    expect(mapProduct({ nutriments: { 'energy-kcal_100g': 100 } }, 'en')).toBeNull()
    expect(mapProduct(null, 'en')).toBeNull()
  })
})

describe('searchOff', () => {
  it('dedupes results and tolerates a malformed payload', async () => {
    const prod = { code: '1', product_name: 'A', nutriments: { 'energy-kcal_100g': 100 } }
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(Response.json({ hits: [prod, prod] }))
    expect(await searchOff('a', 'en')).toHaveLength(1)
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(Response.json({ hits: 'nope' }))
    expect(await searchOff('a', 'en')).toEqual([])
  })

  it('sends plain terms to the search service and reads its brand list', async () => {
    const hit = {
      code: '1',
      product_name: 'A',
      brands: ['xx:Tara', 'xx:Other'],
      nutriments: { 'energy-kcal_100g': 60 },
    }
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.resolve(Response.json({ hits: [hit] })))
    const [p] = await searchOff('Milk (3% AND "x:', 'he')
    expect(p?.brand).toBe('Tara')
    const input = spy.mock.calls[0]?.[0]
    const url = new URL(typeof input === 'string' ? input : '')
    expect(url.origin + url.pathname).toBe('https://search.openfoodfacts.org/search')
    expect(url.searchParams.get('q')).toBe('milk 3% and x*')
    expect(url.searchParams.get('langs')).toBe('he,en')
  })

  it('finds a product by name plus brand, which free-text search does not index', async () => {
    const prod = {
      code: '7290109847689',
      product_name: 'מקרל בשמן צמחי',
      brands: ['xx:השף המהיר המקורי'],
      nutriments: { 'energy-kcal_100g': 183 },
    }
    const other = { code: '2', product_name: 'טונה', brands: ['xx:השף'], nutriments: { 'energy-kcal_100g': 100 } }
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const q = new URL(typeof input === 'string' ? input : '').searchParams.get('q') ?? ''
      return Promise.resolve(Response.json({ hits: q.startsWith('brands:*השף*') ? [prod, other] : [] }))
    })
    const rows = await searchOff('מקרל השף המהיר', 'he')
    expect(rows.map((r) => r.id)).toEqual(['7290109847689'])
  })

  it('a barcode it does not know is no result, a failing service is an error', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(null, { status: 404 }))
    expect(await searchOff('7290000000001', 'en')).toEqual([])
    spy.mockResolvedValueOnce(new Response(null, { status: 503 }))
    await expect(searchOff('7290000000001', 'en')).rejects.toThrow('503')
  })

  it('looks up barcodes directly', async () => {
    const spy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(Response.json({ product: { product_name: 'B', nutriments: { 'energy-kcal_100g': 50 } } }))
    expect(await searchOff('7290000000001', 'en')).toHaveLength(1)
    expect(spy.mock.calls[0]?.[0]).toContain('/api/v2/product/7290000000001.json')
  })
})
