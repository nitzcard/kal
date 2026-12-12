import type { Page } from '@playwright/test'
import { addHummus, expect, HUMMUS, t, test } from './fixtures'

const food = (page: Page) => page.getByRole('main').getByRole('button', { name: new RegExp(`^${HUMMUS.name}`) })

test('copy one food from its Edit entry sheet into another meal', async ({ signedIn: page }) => {
  const sheet = await addHummus(page)
  await sheet
    .getByRole('button', { name: t('close') })
    .first()
    .click()
  await expect(food(page)).toHaveCount(1)

  await food(page).click()
  const edit = page.getByRole('dialog', { name: t('editEntry') })
  await edit.getByRole('button', { name: t('copy'), exact: true }).click()
  await expect(edit).toBeHidden()
  const copy = page.getByRole('dialog', { name: t('copyFood', { name: HUMMUS.name }) })
  await copy.getByRole('button', { name: new RegExp(t('meal')) }).click()
  await page.getByRole('option', { name: t('breakfast') }).click()
  await copy.getByRole('button', { name: t('copyFoods', { n: 1 }) }).click()
  await expect(copy).toBeHidden()
  await expect(food(page)).toHaveCount(2)
})

test('copy a whole day to today', async ({ signedIn: page }) => {
  await page.getByRole('button', { name: t('prevDay') }).click()
  const sheet = await addHummus(page)
  await sheet
    .getByRole('button', { name: t('close') })
    .first()
    .click()

  await page.getByRole('button', { name: t('copyDay') }).click()
  const copy = page.getByRole('dialog', { name: t('copyDay') })
  await copy.getByRole('button', { name: t('copyFoods', { n: 1 }) }).click()
  await expect(copy).toBeHidden()

  await page.getByRole('button', { name: t('nextDay') }).click()
  await expect(food(page)).toHaveCount(1)
})
