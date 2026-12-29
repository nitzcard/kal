import type { Page } from '@playwright/test'
import { addHummus, expect, HUMMUS, t, test } from './fixtures'

const food = (page: Page) => page.getByRole('main').getByRole('button', { name: new RegExp(`^${HUMMUS.name}`) })

test('copy one food from a past day straight to today, no picker', async ({ signedIn: page }) => {
  await page.getByRole('button', { name: t('prevDay') }).click()
  const sheet = await addHummus(page)
  await sheet
    .getByRole('button', { name: t('close') })
    .first()
    .click()
  await expect(food(page)).toHaveCount(1)

  await food(page).click()
  const edit = page.getByRole('dialog', { name: t('foodDetails') })
  await edit.getByRole('button', { name: t('copy'), exact: true }).click()
  await expect(edit).toBeHidden()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  // The toast says where it went, and View jumps there.
  await page.getByRole('button', { name: t('viewCopy') }).click()
  await expect(page.getByRole('button', { name: t('backToToday') })).toHaveCount(0)
  await expect(food(page)).toHaveCount(1)
})

test('copy a whole day straight to today', async ({ signedIn: page }) => {
  await page.getByRole('button', { name: t('prevDay') }).click()
  const sheet = await addHummus(page)
  await sheet
    .getByRole('button', { name: t('close') })
    .first()
    .click()

  await page.getByRole('button', { name: t('copyDay') }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await page.getByRole('button', { name: t('nextDay') }).click()
  await expect(food(page)).toHaveCount(1)
})
