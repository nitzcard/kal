import { describe, expect, it } from 'vite-plus/test'
import { extractPageFood, htmlToText, isLink, offBarcode } from './pageFood'

describe('extractPageFood', () => {
  it('reads schema.org nutrition from JSON-LD', () => {
    const html = `<html><head><title>Oats | Shop</title>
      <script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Product","name":"Rolled oats",
      "nutrition":{"@type":"NutritionInformation","servingSize":"100 g","calories":"389 kcal","proteinContent":"16.9 g",
      "carbohydrateContent":"66.3 g","fatContent":"6.9 g","fiberContent":"10.6 g"}}]}</script></head><body></body></html>`
    expect(extractPageFood(html)).toMatchObject({
      name: 'Rolled oats',
      nutrition: { kcal: 389, protein: 16.9, carbs: 66.3, fat: 6.9, fiber: 10.6, basis: 'g100' },
    })
  })

  it('keeps a JSON-LD serving size that is not 100 g', () => {
    const html = `<script type="application/ld+json">{"@type":"Recipe","name":"Shakshuka",
      "nutrition":{"servingSize":"350 g","calories":"420","proteinContent":"20 g"}}</script>`
    expect(extractPageFood(html).nutrition).toMatchObject({ kcal: 420, protein: 20, basis: 'serving', grams: 350 })
  })

  it('reads a Hebrew nutrition table, skipping "of which" rows and a marketing line', () => {
    const html = `<html><head><meta property="og:title" content="קוטג' 5% | שופרסל"></head><body>
      <p>מעדן דל שומן ועשיר בחלבון</p>
      <h3>ערכים תזונתיים ל-100 גרם</h3>
      <table>
        <tr><td>אנרגיה (קלוריות)</td><td>94</td></tr>
        <tr><td>חלבונים (גרם)</td><td>11</td></tr>
        <tr><td>פחמימות (גרם)</td><td>1.5</td></tr>
        <tr><td>מתוכן סוכרים (גרם)</td><td>1.5</td></tr>
        <tr><td>שומנים (גרם)</td><td>5</td></tr>
        <tr><td>מתוכם שומן רווי (גרם)</td><td>3.2</td></tr>
        <tr><td>נתרן (מ"ג)</td><td>350</td></tr>
      </table></body></html>`
    const r = extractPageFood(html)
    expect(r.name).toBe("קוטג' 5%")
    expect(r.nutrition).toEqual({ kcal: 94, protein: 11, carbs: 1.5, fat: 5, fiber: 0, basis: 'g100' })
    expect(r.text).toContain('ערכים תזונתיים')
  })

  it('prefers kcal over kJ in an English label', () => {
    const html = `<div>Nutrition per 100g</div><div>Energy 1046 kJ / 250 kcal</div><div>Fat 9.1 g</div>
      <div>Carbohydrate 30 g</div><div>Fibre 2.5 g</div><div>Protein 12 g</div>`
    expect(extractPageFood(html).nutrition).toEqual({
      kcal: 250,
      protein: 12,
      carbs: 30,
      fat: 9.1,
      fiber: 2.5,
      basis: 'g100',
    })
  })

  it('finds nothing on a page without labels', () => {
    const r = extractPageFood('<title>About us</title><p>We love food.</p>')
    expect(r).toEqual({ name: 'About us', nutrition: null, text: 'We love food.' })
  })
})

describe('helpers', () => {
  it('turns HTML into text', () => {
    expect(htmlToText('<p>a&amp;b</p><script>x()</script><p>&#1488;</p>')).toBe('a&b\nא')
  })

  it('tells links and Open Food Facts barcodes', () => {
    expect(isLink('https://x.co/a')).toBe(true)
    expect(isLink('www.x.co')).toBe(true)
    expect(isLink('cottage')).toBe(false)
    expect(offBarcode('https://world.openfoodfacts.org/product/7290004131074/cottage')).toBe('7290004131074')
    expect(offBarcode('https://il.openfoodfacts.org/מוצר/1')).toBeUndefined()
  })
})
