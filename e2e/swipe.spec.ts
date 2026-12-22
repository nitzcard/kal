import type { Locator, Page } from '@playwright/test'
import { expect, HUMMUS, openAddFood, t, test } from './fixtures'

test.skip(({ hasTouch }) => !hasTouch, 'Swiping a sheet is a touch gesture')

/** A real finger drag (CDP touch events), so the browser scrolls, cancels and clicks as on a phone. */
async function swipe(page: Page, from: { x: number; y: number }, by: { x?: number; y?: number }) {
  const cdp = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', part = 0) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x: from.x + (by.x ?? 0) * part, y: from.y + (by.y ?? 0) * part }],
    })
  await touch('touchStart')
  for (let i = 1; i <= 10; i++) await touch('touchMove', i / 10)
  await touch('touchEnd')
  await cdp.detach()
}

/** Waits for the slide-in to end, so the spot measured is the spot touched. */
async function middle(el: Locator) {
  await el.evaluate((node) =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity && node.isConnected)
        .map((a) => a.finished.catch(() => {})),
    ),
  )
  const box = await el.boundingBox()
  if (!box) throw new Error('not on screen')
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

test('a swipe down on the empty part of a sheet closes it', async ({ signedIn: page }) => {
  const sheet = await openAddFood(page)
  await swipe(page, await middle(sheet), { y: 180 })
  await expect(sheet).toBeHidden()
})

test('a swipe down across the focused search box closes the sheet', async ({ signedIn: page }) => {
  const sheet = await openAddFood(page)
  const box = sheet.getByRole('searchbox')
  await box.focus()
  await swipe(page, await middle(box), { y: 180 })
  await expect(sheet).toBeHidden()
})

test('a swipe down that starts on a button closes the sheet without pressing it', async ({ signedIn: page }) => {
  const sheet = await openAddFood(page)
  await sheet.getByRole('searchbox').fill('חומוס')
  const row = sheet.getByRole('button', { name: new RegExp(`^${HUMMUS.name}`) })
  // A short drag springs back and picks nothing; a tap still does.
  await swipe(page, await middle(row), { y: 40 })
  await page.waitForTimeout(200) // React Aria presses up to 80 ms after the finger lifts
  await expect(row).toBeVisible()
  const spot = await middle(row)
  await page.touchscreen.tap(spot.x, spot.y)
  await expect(sheet.getByRole('button', { name: t('add'), exact: true })).toBeVisible()
  await swipe(page, await middle(sheet.getByRole('button', { name: t('add'), exact: true })), { y: 180 })
  await expect(sheet).toBeHidden()
  await expect(page.getByText(HUMMUS.name)).toHaveCount(0)
})

test('a swipe up or sideways leaves the sheet open', async ({ signedIn: page }) => {
  const sheet = await openAddFood(page)
  const spot = await middle(sheet)
  await swipe(page, spot, { y: -150 })
  await swipe(page, spot, { x: 150, y: 20 })
  await page.waitForTimeout(200)
  await expect(sheet).toBeVisible()
})

test('a scrolled sheet scrolls back to its top before a swipe closes it', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 330 })
  await page.addInitScript(() => localStorage.removeItem('kal-welcomed'))
  await page.goto('/')
  const sheet = page.getByRole('dialog', { name: t('welcomeTitle') })
  const list = sheet.getByRole('list')
  const scroller = list.locator('..')
  await expect(sheet).toBeVisible()
  await scroller.evaluate((el) => el.scrollTo(0, 60))
  const box = await scroller.boundingBox()
  if (!box) throw new Error('not on screen')
  const spot = { x: box.x + box.width / 2, y: box.y + 20 }
  await swipe(page, spot, { y: 200 })
  await expect.poll(() => scroller.evaluate((el) => el.scrollTop)).toBe(0)
  await expect(sheet).toBeVisible()
  await swipe(page, spot, { y: 200 })
  await expect(sheet).toBeHidden()
})

test('the calendar closes with a swipe down on its days, picking none', async ({ signedIn: page }) => {
  await page.locator('.date-title').click()
  const grid = page.getByRole('grid')
  await expect(grid).toBeVisible()
  await swipe(page, await middle(grid), { y: 150 })
  await expect(grid).toBeHidden()
  await expect(page.getByRole('button', { name: t('backToToday') })).toBeHidden()
})
