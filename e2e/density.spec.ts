import { expect, HUMMUS, openAddFood, test } from './fixtures'

const shot = (name: string, project: string) => process.env.SHOTS && `${process.env.SHOTS}/${project}-${name}.png`

test('food rows show calories per gram and protein per 100 kcal', async ({ signedIn: page }, info) => {
  const today = await page.evaluate(() => new Date().toLocaleDateString('sv-SE'))
  const food = { date: today, meal: 'lunch', source: 'manual', carbs: 0, createdAt: Date.now() }
  const entries = [
    { ...food, id: 'c', name: 'חזה עוף', amount: '150 גרם', kcal: 248, protein: 46.5, fat: 5, fiber: 0 },
    { ...food, id: 'o', name: 'שמן זית', amount: '10 g', kcal: 88, protein: 0, fat: 10, fiber: 0 },
    { ...food, id: 'b', name: 'לחם', amount: '2 פרוסות', kcal: 160, protein: 9.6, fat: 2, fiber: 4 },
  ]
  expect((await page.request.post('/api/entries', { data: { entries } })).status()).toBe(204)
  await page.reload()

  const row = (name: string) => page.getByRole('main').locator('.entry').filter({ hasText: name })
  // Chicken: 1.65 kcal in each gram, 18.8 g protein per 100 kcal: a good protein food (bold).
  const chicken = row('חזה עוף')
  await expect(chicken.locator('.density-chip.kcal')).toContainText('1g:1.7cal')
  await expect(chicken.locator('.density-chip.protein.good')).toContainText('100cal:18.8g')
  // Oil has no protein: calories only. Bread has no weight: protein only, under 10 so not bold.
  await expect(row('שמן זית').locator('.density-chip.kcal')).toContainText('1g:8.8cal')
  await expect(row('שמן זית').locator('.density-chip.protein')).toHaveCount(0)
  await expect(row('לחם').locator('.density-chip.kcal')).toHaveCount(0)
  await expect(row('לחם').locator('.density-chip.protein:not(.good)')).toContainText('100cal:6g')
  // On the owner's phones (384px and up) the chips share the amount line; narrower ones wrap them under it.
  if (page.viewportSize()!.width >= 384) {
    const [line, chip] = await Promise.all([
      chicken.locator('.food-meta-text').boundingBox(),
      chicken.locator('.density-chip.kcal').boundingBox(),
    ])
    expect(Math.abs(line!.y + line!.height / 2 - (chip!.y + chip!.height / 2))).toBeLessThan(3)
  }
  const diary = shot('diary', info.project.name)
  if (diary) await page.screenshot({ path: diary })

  const sheet = await openAddFood(page)
  // History rows carry the weight in their amount.
  await expect(sheet.locator('.entry').filter({ hasText: 'חזה עוף' }).locator('.density-chip.kcal')).toContainText(
    '1g:1.7cal',
  )
  const history = shot('history', info.project.name)
  if (history) await page.screenshot({ path: history })
  // A search result already says per 100 g: no chip below 6 g per 100 kcal.
  await sheet.getByRole('searchbox').fill('חומוס')
  const result = sheet.locator('.entry').filter({ hasText: HUMMUS.name })
  // Hummus: 8 g protein in 250 kcal.
  await expect(result.locator('.density-chip.protein')).toHaveCount(0)
  await expect(result.locator('.density-chip.kcal')).toHaveCount(0)
  await expect(result.locator('.density-chip.kcal')).toHaveCount(0)
  const search = shot('search', info.project.name)
  if (search) await page.screenshot({ path: search })
})
