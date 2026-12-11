import type { Page } from '@playwright/test'
import { addHummus, expect, HUMMUS, t, test } from './fixtures'

const food = (page: Page) => page.getByRole('main').getByRole('button', { name: new RegExp(`^${HUMMUS.name}`) })

test('copy a meal into another meal of the same day', async ({ signedIn: page }) => {
  const sheet = await addHummus(page)
  await sheet.getByRole('button', { name: t('close') }).click()
  await expect(food(page)).toHaveCount(1)

  // The food lands in the meal for the time of day, so copy whichever meal has it (the only one with a copy button).
  const meals = (['breakfast', 'lunch', 'dinner', 'snack'] as const).map((m) => t('copyMeal', { meal: t(m) }))
  const copyMeal = new RegExp(`^(${meals.join('|')})$`)
  await page.getByRole('main').getByRole('button', { name: copyMeal }).click()
  const copy = page.getByRole('dialog', { name: copyMeal })
  await copy.getByRole('button', { name: new RegExp(t('meal')) }).click()
  await page.getByRole('option', { name: t('breakfast') }).click()
  await copy.getByRole('button', { name: t('copyFoods', { n: 1 }) }).click()
  await expect(copy).toBeHidden()
  await expect(food(page)).toHaveCount(2)
})

test('copy a whole day to today', async ({ signedIn: page }) => {
  await page.getByRole('button', { name: t('prevDay') }).click()
  const sheet = await addHummus(page)
  await sheet.getByRole('button', { name: t('close') }).click()

  await page.getByRole('button', { name: t('copyDay') }).click()
  const copy = page.getByRole('dialog', { name: t('copyDay') })
  await copy.getByRole('button', { name: t('copyFoods', { n: 1 }) }).click()
  await expect(copy).toBeHidden()

  await page.getByRole('button', { name: t('nextDay') }).click()
  await expect(food(page)).toHaveCount(1)
})
