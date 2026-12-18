import type { Page } from '@playwright/test'
import { addHummus, EGGS, expect, HUMMUS, t, test } from './fixtures'

const food = (page: Page) => page.getByRole('main').getByRole('button', { name: new RegExp(`^${HUMMUS.name}`) })

test('recalculate a day with AI, apply the new values, and undo', async ({ signedIn: page }) => {
  const add = await addHummus(page)
  await add
    .getByRole('button', { name: t('close') })
    .first()
    .click()
  const before = (await food(page).textContent()) ?? ''

  await page.getByRole('button', { name: t('recalcDay') }).click()
  const sheet = page.getByRole('dialog', { name: t('recalcDay') })
  await sheet.getByRole('button', { name: t('recalcRun') }).click()
  // The food keeps its name and amount; only the values change (the mocked AI says 180 kcal).
  await expect(sheet.getByText(HUMMUS.name)).toBeVisible()
  await expect(sheet.getByText(String(EGGS.kcal)).first()).toBeVisible()
  await sheet.getByRole('button', { name: t('recalcApply', { n: 1 }) }).click()
  await expect(sheet).toBeHidden()
  await expect(food(page)).toContainText(String(EGGS.kcal))

  await page.getByRole('button', { name: t('undo') }).click()
  await expect(food(page)).toHaveText(before)
})

test('copy a day as text for another AI', async ({ signedIn: page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const add = await addHummus(page)
  await add
    .getByRole('button', { name: t('close') })
    .first()
    .click()
  await page.getByRole('button', { name: t('recalcDay') }).click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: t('copyAsText') })
    .click()
  await expect(page.getByText(t('recalcCopied'))).toBeVisible()
  const text = await page.evaluate(() => navigator.clipboard.readText())
  expect(text).toContain(t('recalcCopyIntro'))
  expect(text).toContain(`- ${HUMMUS.name}`)
})
