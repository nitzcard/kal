import type { Page } from '@playwright/test'
import { addHummus, expect, HUMMUS, openAddFood, t, test } from './fixtures'

const toastOf = (page: Page) => page.locator('.toast')

/** Logs the hummus, closes Add food and deletes it from the diary, which leaves its Undo toast up. */
async function deleteFromDiary(page: Page) {
  const sheet = await addHummus(page)
  await sheet
    .getByRole('button', { name: t('close') })
    .first()
    .click()
  await page
    .getByRole('main')
    .getByRole('button', { name: new RegExp(`^${HUMMUS.name}`) })
    .click()
  await page
    .getByRole('dialog', { name: t('foodDetails') })
    .getByRole('button', { name: t('delete'), exact: true })
    .click()
  await expect(toastOf(page)).toContainText(t('entryDeleted', { name: HUMMUS.name }))
}

/** Takes the hummus off Add food's history, which shows a toast with Undo over the sheet. */
async function removeFromHistory(page: Page) {
  await page
    .getByRole('dialog', { name: t('addFood') })
    .getByRole('button', { name: t('removeFromHistory') })
    .first()
    .click()
  await expect(toastOf(page)).toContainText(t('foodRemoved', { name: HUMMUS.name }))
}

test('a toast goes when a sheet opens over its page', async ({ signedIn: page }) => {
  await deleteFromDiary(page)
  await openAddFood(page)
  await expect(toastOf(page)).toHaveCount(0)
})

test('on a phone the toast is centred above the nav, and the + button lifts above it', async ({
  signedIn: page,
  isMobile,
}) => {
  test.skip(!isMobile, 'phones only')
  await deleteFromDiary(page)
  const view = page.viewportSize()!
  await expect(async () => {
    const toast = (await toastOf(page).boundingBox())!
    const fab = (await page.getByRole('button', { name: t('addFood'), exact: true }).boundingBox())!
    expect(Math.abs(toast.x + toast.width / 2 - view.width / 2)).toBeLessThanOrEqual(1)
    expect(fab.y + fab.height).toBeLessThanOrEqual(toast.y - 8)
  }).toPass()
})

test('a toast goes when another page opens', async ({ signedIn: page }) => {
  await deleteFromDiary(page)
  await page.getByRole('link', { name: t('navStats') }).click()
  await expect(toastOf(page)).toHaveCount(0)
})

test('a toast over a sheet sits at the bottom, centred, clear of its bottom button', async ({
  signedIn: page,
  isMobile,
}) => {
  await addHummus(page)
  await removeFromHistory(page)
  const view = page.viewportSize()!
  // toPass: it slides up into place.
  await expect(async () => {
    const box = (await toastOf(page).boundingBox())!
    const bottomGap = view.height - (box.y + box.height)
    expect(bottomGap).toBeCloseTo(isMobile ? 64 + 16 : 32, 0)
    expect(Math.abs(box.x + box.width / 2 - view.width / 2)).toBeLessThanOrEqual(1)
  }).toPass()
})

test('with the keyboard open, the toast is one line resting on it', async ({ signedIn: page, isMobile }) => {
  test.skip(!isMobile, 'phones only')
  const sheet = await addHummus(page)
  await sheet.getByRole('searchbox').focus()
  const size = page.viewportSize()!
  const height = Math.round(size.height * 0.55)
  await page.setViewportSize({ width: size.width, height })
  await expect(page.locator('html')).toHaveAttribute('data-keyboard', '')
  await removeFromHistory(page)
  await expect(async () => {
    const box = (await toastOf(page).boundingBox())!
    expect(height - (box.y + box.height)).toBeCloseTo(8, 0)
    expect(box.height).toBeLessThanOrEqual(48)
  }).toPass()
})
