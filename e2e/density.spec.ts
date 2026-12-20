import { expect, HUMMUS, openAddFood, t, test } from './fixtures'

const shot = (name: string, project: string) => process.env.SHOTS && `${process.env.SHOTS}/${project}-${name}.png`

test('food rows show calories per gram and protein in 100 g against 10 g', async ({ signedIn: page }, info) => {
  const today = await page.evaluate(() => new Date().toLocaleDateString('sv-SE'))
  const food = { date: today, meal: 'lunch', source: 'manual', carbs: 0, createdAt: Date.now() }
  const entries = [
    { ...food, id: 'c', name: 'חזה עוף', amount: '150 גרם', kcal: 248, protein: 46.5, fat: 5, fiber: 0 },
    { ...food, id: 'o', name: 'שמן זית', amount: '10 g', kcal: 88, protein: 0, fat: 10, fiber: 0 },
    { ...food, id: 'b', name: 'לחם', amount: '2 פרוסות', kcal: 160, protein: 7, fat: 2, fiber: 4 },
  ]
  expect((await page.request.post('/api/entries', { data: { entries } })).status()).toBe(204)
  await page.reload()

  const row = (name: string) => page.getByRole('main').locator('.entry').filter({ hasText: name })
  // Chicken: 1.65 kcal in each gram, 31 g protein in 100 g (×3.1).
  const chicken = row('חזה עוף')
  await expect(chicken.locator('.density-chip.kcal')).toContainText('1g:1.7cal')
  await expect(chicken.locator('.density-chip.protein')).toContainText('×3.1')
  // Oil has no protein: calories only. Bread has no weight: nothing.
  await expect(row('שמן זית').locator('.density-chip.kcal')).toContainText('1g:8.8cal')
  await expect(row('שמן זית').locator('.density-chip.protein')).toHaveCount(0)
  await expect(row('לחם').locator('.density-chip')).toHaveCount(0)
  // The chips share the amount line: the row is no taller than before.
  const [line, chip] = await Promise.all([
    chicken.locator('.food-meta-text').boundingBox(),
    chicken.locator('.density-chip.kcal').boundingBox(),
  ])
  expect(Math.abs(line!.y + line!.height / 2 - (chip!.y + chip!.height / 2))).toBeLessThan(3)
  const diary = shot('diary', info.project.name)
  if (diary) await page.screenshot({ path: diary })

  // An (i) on the meal explains them.
  await page
    .getByRole('main')
    .getByRole('button', { name: t('densityAbout') })
    .click()
  const tip = page.getByRole('dialog', { name: t('densityAbout') })
  await expect(tip).toContainText(t('densityInfoProtein'))
  const tipShot = shot('info', info.project.name)
  if (tipShot) await page.screenshot({ path: tipShot })
  await tip.getByRole('button', { name: t('close') }).click()
  await expect(tip).toBeHidden()

  const sheet = await openAddFood(page)
  // History rows carry the weight in their amount.
  await expect(sheet.locator('.entry').filter({ hasText: 'חזה עוף' }).locator('.density-chip.kcal')).toContainText(
    '1g:1.7cal',
  )
  const history = shot('history', info.project.name)
  if (history) await page.screenshot({ path: history })
  // A search result already says per 100 g: protein only.
  await sheet.getByRole('searchbox').fill('חומוס')
  const result = sheet.locator('.entry').filter({ hasText: HUMMUS.name })
  // Hummus has 8 g in 100 g: under ×1, so no protein chip.
  await expect(result.locator('.density-chip')).toHaveCount(0)
  await expect(result.locator('.density-chip.kcal')).toHaveCount(0)
  const search = shot('search', info.project.name)
  if (search) await page.screenshot({ path: search })
})
