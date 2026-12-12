import { expect, t, test } from './fixtures'

test('protein shows g per kg of body weight, marked once it reaches 1.6', async ({ signedIn: page }, info) => {
  // The page's own today (Asia/Jerusalem), not the test runner's.
  const today = await page.evaluate(() => new Date().toLocaleDateString('sv-SE'))
  const bar = page.getByRole('meter', { name: t('proteinMinShort') })
  // No weigh-in yet: grams only.
  await expect(bar).toBeVisible()
  await expect(bar.locator('.per-kg')).toHaveCount(0)

  expect((await page.request.put(`/api/weights/${today}`, { data: { kg: 80 } })).status()).toBe(204)
  const food = { date: today, meal: 'lunch', source: 'manual', carbs: 0, fat: 10, fiber: 0, createdAt: Date.now() }
  const add = (id: string, protein: number) =>
    page.request.post('/api/entries', {
      data: { entries: [{ ...food, id, name: `Chicken ${id}`, kcal: protein * 5, protein }] },
    })
  expect((await add('a', 100)).status()).toBe(204)
  await page.reload()
  await expect(bar.locator('.per-kg')).toHaveText('1.3×')
  await expect(bar.locator('.per-kg')).not.toHaveClass(/met/)

  expect((await add('b', 36)).status()).toBe(204)
  await page.reload()
  await expect(bar.locator('.per-kg.met')).toHaveText('1.7×')
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${info.project.name}.png` })
})
