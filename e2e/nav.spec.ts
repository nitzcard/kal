import { expect, t, test } from './fixtures'

test('Settings is the last item in the navigation', async ({ signedIn: page }) => {
  const links = page.getByRole('navigation').getByRole('link')
  await expect(links.last()).toHaveAccessibleName(t('navSettings'))
})

test('every tab opens its page', async ({ signedIn: page }) => {
  const nav = page.getByRole('navigation')
  for (const key of ['navStats', 'navResearch', 'askNav', 'navSettings', 'navDiary'] as const) {
    await nav.getByRole('link', { name: t(key) }).click()
    await expect(page).toHaveTitle(new RegExp(`^${t(key)}`))
  }
})

test('the + button does not cover the navigation', async ({ signedIn: page }) => {
  const fab = await page.getByRole('button', { name: t('addFood'), exact: true }).boundingBox()
  const nav = await page.getByRole('navigation').boundingBox()
  expect(fab && nav).toBeTruthy()
  if (!fab || !nav) return
  const overlaps =
    fab.x < nav.x + nav.width && nav.x < fab.x + fab.width && fab.y < nav.y + nav.height && nav.y < fab.y + fab.height
  expect(overlaps).toBe(false)
})

test('light/dark and feedback sit in the title row on every page and scroll away with it', async ({
  signedIn: page,
}) => {
  const nav = page.getByRole('navigation')
  for (const key of ['navDiary', 'navStats', 'navResearch', 'askNav', 'navSettings'] as const) {
    await nav.getByRole('link', { name: t(key) }).click()
    await expect(page).toHaveTitle(new RegExp(`^${t(key)}`))
    const quick = page.locator('.quick')
    const theme = quick.getByRole('button', { name: t('toDarkMode') })
    const feedback = quick.getByRole('button', { name: t('feedback') })
    const [a, b] = [await theme.boundingBox(), await feedback.boundingBox()]
    expect(a && b).toBeTruthy()
    if (!a || !b) return
    // Near the top of the page, in the flow: nothing fixed over the content.
    expect(a.y).toBeLessThan(120)
    expect(Math.abs(a.y - b.y)).toBeLessThan(2)
    await expect(quick).not.toHaveCSS('position', 'fixed')
  }
})

test('dragging toward tomorrow from today keeps the day locked in place', async ({ signedIn: page }) => {
  const body = page.locator('.day-body')
  // Let the day's slide-in finish first, so only the drag moves the body.
  await body.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
  const shift = (from: number, to: number) =>
    body.evaluate(
      (el, { a, b }) => {
        const touch = (x: number) => new Touch({ identifier: 1, target: el, clientX: x, clientY: 300 })
        el.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [touch(a)] }))
        el.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, touches: [touch(b)] }))
        return new Promise<string>((done) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => {
              const matrix = getComputedStyle(el).transform
              el.dispatchEvent(new TouchEvent('touchend', { bubbles: true, changedTouches: [touch(b)] }))
              done(matrix)
            }),
          ),
        )
      },
      { a: from, b: to },
    )
  // Forward follows the page direction: left in LTR, right in RTL.
  const rtl = await page.evaluate(() => document.dir === 'rtl')
  const [forwardFrom, forwardTo] = rtl ? [100, 250] : [250, 100]
  const locked = await shift(forwardFrom, forwardTo)
  expect(locked === 'none' || /matrix\(1, 0, 0, 1, 0, 0\)/.test(locked)).toBe(true)
  await expect(page.locator('.swipe-cue')).toHaveCount(0)
  const back = await shift(forwardTo, forwardFrom)
  expect(back).not.toMatch(/matrix\(1, 0, 0, 1, 0, 0\)|^none$/)
})
