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

  it('converts kJ when kcal is missing and prefers the Hebrew name', () => {
    const p = mapProduct({ product_name: 'Bamba', product_name_he: 'במבה', nutriments: { energy_100g: 2092 } }, 'he')
    expect(p?.name).toBe('במבה')
    expect(p?.kcal).toBeCloseTo(500)
  })

  it('rejects products without a name or energy', () => {
    expect(mapProduct({ product_name: 'X', nutriments: {} }, 'en')).toBeNull()
    expect(mapProduct({ nutriments: { 'energy-kcal_100g': 100 } }, 'en')).toBeNull()
    expect(mapProduct(null, 'en')).toBeNull()
  })
})

describe('searchOff', () => {
  it('dedupes results and tolerates a malformed payload', async () => {
    const prod = { code: '1', product_name: 'A', nutriments: { 'energy-kcal_100g': 100 } }
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(Response.json({ products: [prod, prod] }))
    expect(await searchOff('a', 'en')).toHaveLength(1)
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(Response.json({ products: 'nope' }))
    expect(await searchOff('a', 'en')).toEqual([])
  })

  it('looks up barcodes directly', async () => {
    const spy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(Response.json({ product: { product_name: 'B', nutriments: { 'energy-kcal_100g': 50 } } }))
    expect(await searchOff('7290000000001', 'en')).toHaveLength(1)
    expect(spy.mock.calls[0]?.[0]).toContain('/api/v2/product/7290000000001.json')
  })
})
