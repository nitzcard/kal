import { expect, HUMMUS, openAddFood, test } from './fixtures'

const shot = (name: string, project: string) => process.env.SHOTS && `${process.env.SHOTS}/${project}-${name}.png`

test('food rows show calories per 100 g and protein and fiber per calorie', async ({ signedIn: page }, info) => {
  const today = await page.evaluate(() => new Date().toLocaleDateString('sv-SE'))
  const food = { date: today, meal: 'lunch', source: 'manual', carbs: 0, createdAt: Date.now() }
  const entries = [
    { ...food, id: 'c', name: 'חזה עוף', amount: '150 גרם', kcal: 248, protein: 46.5, fat: 5, fiber: 0 },
    { ...food, id: 'o', name: 'שיבולת שועל', amount: '40 g', kcal: 152, protein: 5.3, fat: 2.6, fiber: 4 },
  ]
  expect((await page.request.post('/api/entries', { data: { entries } })).status()).toBe(204)
  await page.reload()

  // Chicken: 165 kcal per 100 g, 18.8 g protein per 100 kcal (×1.9), no fiber (left out).
  const chicken = page.getByRole('main').locator('.entry').filter({ hasText: 'חזה עוף' })
  await expect(chicken.locator('.density-chip.kcal')).toContainText('165/100g')
  await expect(chicken.locator('.density-chip.protein.met')).toContainText('×1.9')
  await expect(chicken.locator('.density-chip.fiber')).toHaveCount(0)
  // Oats: protein under ×1 (plain), fiber ×1.9 (bold).
  const oats = page.getByRole('main').locator('.entry').filter({ hasText: 'שיבולת שועל' })
  await expect(oats.locator('.density-chip.protein')).not.toHaveClass(/met/)
  await expect(oats.locator('.density-chip.fiber.met')).toContainText('×1.9')
  // The chips share the amount line: the row is no taller than before.
  const [line, chip] = await Promise.all([
    chicken.locator('.food-meta-text').boundingBox(),
    chicken.locator('.density-chip.kcal').boundingBox(),
  ])
  expect(Math.abs(line!.y + line!.height / 2 - (chip!.y + chip!.height / 2))).toBeLessThan(3)
  const diary = shot('diary', info.project.name)
  if (diary) await page.screenshot({ path: diary })

  const sheet = await openAddFood(page)
  // History rows carry the weight in their amount, so they get the calories per 100 g too.
  await expect(sheet.locator('.entry').filter({ hasText: 'חזה עוף' }).locator('.density-chip.kcal')).toContainText(
    '165/100g',
  )
  // A search result is already per 100 g: only the ratios. Hummus: 3.2 g protein (×0.3), 2.4 g fiber (×1.7) per 100 kcal.
  await sheet.getByRole('searchbox').fill('חומוס')
  const result = sheet.locator('.entry').filter({ hasText: HUMMUS.name })
  await expect(result.locator('.density-chip.protein')).toContainText('×0.3')
  await expect(result.locator('.density-chip.fiber')).toContainText('×1.7')
  await expect(result.locator('.density-chip.kcal')).toHaveCount(0)
  const search = shot('search', info.project.name)
  if (search) await page.screenshot({ path: search })
})
