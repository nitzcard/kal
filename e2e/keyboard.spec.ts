import type { Locator, Page } from '@playwright/test'
import { addHummus, ANSWER, expect, HUMMUS, openAddFood, t, test } from './fixtures'

/*
 * A phone's keyboard opening, as Android does it (interactive-widget=resizes-content): the page shrinks to the area
 * above it. Every screen with a text field must then fill that area, with nothing left under its last row.
 * iOS pans instead of shrinking the page; Chromium can't emulate that, so it is only covered by the CSS variables.
 */
async function openKeyboard(page: Page, field: Locator) {
  await field.focus()
  const size = page.viewportSize()!
  const height = Math.round(size.height * 0.55)
  await page.setViewportSize({ width: size.width, height })
  await expect(page.locator('html')).toHaveAttribute('data-keyboard', '')
  return height
}

const bottomOf = async (el: Locator) => {
  const box = (await el.boundingBox())!
  return box.y + box.height
}

test.beforeEach(({ isMobile }) => test.skip(!isMobile, 'phones only'))

test('Ask about the day: the input rests on the keyboard, no padding under it', async ({ signedIn: page }) => {
  await page.getByRole('button', { name: t('askDay') }).click()
  const sheet = page.getByRole('dialog', { name: t('askDayTitle') })
  await expect(sheet.getByText(ANSWER)).toBeVisible()
  const box = sheet.getByRole('textbox', { name: t('askLabel') })
  const height = await openKeyboard(page, box)
  await expect(async () => {
    expect(await bottomOf(sheet)).toBeCloseTo(height, 0)
    expect(height - (await bottomOf(box.locator('xpath=ancestor::form')))).toBeLessThanOrEqual(20)
  }).toPass()
  await expect(sheet.getByText(ANSWER)).toBeInViewport()
})

test('Edit entry: the sheet gets the whole area above the keyboard', async ({ signedIn: page }) => {
  const add = await addHummus(page)
  await add
    .getByRole('button', { name: t('close') })
    .first()
    .click()
  await page
    .getByRole('main')
    .getByRole('button', { name: new RegExp(`^${HUMMUS.name}`) })
    .click()
  const sheet = page.getByRole('dialog', { name: t('editEntry') })
  const name = sheet.getByRole('textbox', { name: t('name') })
  const height = await openKeyboard(page, name)
  await expect(async () => {
    const box = (await sheet.boundingBox())!
    expect(box.y).toBeGreaterThanOrEqual(0)
    expect(box.y + box.height).toBeCloseTo(height, 0)
  }).toPass()
  await expect(name).toBeInViewport()
  // The rest of the form scrolls into reach.
  await sheet.getByRole('button', { name: t('save') }).scrollIntoViewIfNeeded()
  await expect(sheet.getByRole('button', { name: t('save') })).toBeInViewport()
})

test('Add food fills the visible page, with no strip above it', async ({ signedIn: page }) => {
  const sheet = await addHummus(page)
  const height = await openKeyboard(page, sheet.getByRole('searchbox'))
  await expect(async () => {
    const box = (await sheet.boundingBox())!
    expect(box.y).toBeCloseTo(0, 0)
    expect(box.height).toBeCloseTo(height, 0)
  }).toPass()
  // Only the results scroll, never the sheet itself.
  const body = sheet.locator('.food-list').locator('xpath=ancestor::*[contains(@class, "body")][1]')
  expect(await body.evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(0)
  // Any strip the browser leaves under the page takes the sheet's colour, not a black band.
  const bodyBg = await page.locator('body').evaluate((el) => getComputedStyle(el).backgroundColor)
  expect(bodyBg).toBe(await sheet.evaluate((el) => getComputedStyle(el.parentElement!).backgroundColor))
})

test('Thoughts for the day: the page fills the area above the keyboard, no nav gap', async ({ signedIn: page }) => {
  const box = page.getByRole('textbox', { name: t('thoughtsTitle') })
  const height = await openKeyboard(page, box)
  await expect(page.getByRole('navigation')).toBeHidden()
  // A phone scrolls the focused field into view as the keyboard opens; emulation doesn't.
  await box.scrollIntoViewIfNeeded()
  await expect(box).toBeInViewport()
  const app = page.locator('.app')
  expect(await bottomOf(app)).toBeCloseTo(height, 0)
  // Scrolled to the end, the last row sits just above the keyboard, not a nav's height above it.
  await app.evaluate((el) => el.scrollTo(0, el.scrollHeight))
  expect(height - (await bottomOf(box))).toBeLessThanOrEqual(40)
})

test('Add food: tapping a search result with the keyboard open opens its amount step, Add saves it', async ({
  signedIn: page,
}) => {
  const sheet = await openAddFood(page)
  const search = sheet.getByRole('searchbox')
  await search.fill('חומוס')
  await openKeyboard(page, search)
  const result = sheet.getByRole('button', { name: new RegExp(`^${HUMMUS.name}`) }).first()
  await result.scrollIntoViewIfNeeded()
  await search.focus()
  // A real finger: the tap moves focus off the search box before its click arrives. The layout must hold still.
  const box = (await result.boundingBox())!
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
  const add = sheet.getByRole('button', { name: t('add'), exact: true })
  await expect(add).toBeVisible()
  // Nothing is logged until Add.
  await expect(sheet.getByRole('button', { name: `${t('editEntry')}: ${HUMMUS.name}` })).toBeHidden()
  await add.click()
  await expect(sheet.getByRole('button', { name: `${t('editEntry')}: ${HUMMUS.name}` })).toBeVisible()
  await sheet
    .getByRole('button', { name: t('close') })
    .first()
    .click()
  const row = page.getByRole('main').getByRole('button', { name: new RegExp(`^${HUMMUS.name}`) })
  await expect(row).toBeVisible()
  await page.reload()
  await expect(row).toBeVisible()
})
