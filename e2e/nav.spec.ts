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

test('light/dark, feedback and sign out sit in the title row on every page', async ({ signedIn: page }) => {
  const nav = page.getByRole('navigation')
  for (const key of ['navDiary', 'navStats', 'navResearch', 'askNav', 'navSettings'] as const) {
    await nav.getByRole('link', { name: t(key) }).click()
    await expect(page).toHaveTitle(new RegExp(`^${t(key)}`))
    const quick = page.locator('.quick')
    const theme = quick.getByRole('button', { name: t('toDarkMode') })
    const feedback = quick.getByRole('button', { name: t('feedback') })
    const signOut = quick.getByRole('button', { name: t('signOut') })
    const [a, b, c] = [await theme.boundingBox(), await feedback.boundingBox(), await signOut.boundingBox()]
    expect(a && b && c).toBeTruthy()
    if (!a || !b || !c) return
    // Near the top of the page, in the flow: nothing fixed over the content.
    expect(a.y).toBeLessThan(120)
    expect(Math.abs(a.y - b.y)).toBeLessThan(2)
    expect(Math.abs(a.y - c.y)).toBeLessThan(2)
    // The row fits: nothing pushed off the side of the screen.
    expect(c.x).toBeGreaterThanOrEqual(0)
    expect(c.x + c.width).toBeLessThanOrEqual(page.viewportSize()?.width ?? 0)
    await expect(quick).not.toHaveCSS('position', 'fixed')
  }
})

test('dragging toward tomorrow from today keeps the day locked in place', async ({ signedIn: page }) => {
  test.skip(!test.info().project.use.hasTouch, 'The day swipe is a touch gesture; desktop steps days with the arrows')
  const body = page.locator('.day-body')
  // Let the day's slide-in finish first, so only the drag moves the body.
  await body.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
  // A real finger drag (CDP touch events): how far the body moved mid-drag, and whether anything animates after release.
  const cdp = await page.context().newCDPSession(page)
  const box = await body.boundingBox()
  const width = page.viewportSize()?.width ?? 0
  expect(box).toBeTruthy()
  if (!box) return
  // Near the top of the summary card, clear of the floating + button.
  const y = box.y + 40
  const drag = async (from: number, to: number) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from, y }] })
    for (let i = 1; i <= 8; i++) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: from + ((to - from) * i) / 8, y }],
      })
    }
    await page.waitForTimeout(50)
    const moved = (await body.boundingBox())?.x ?? box.x
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    const running = await body.evaluate(
      (el) =>
        new Promise<number>((done) =>
          requestAnimationFrame(() => done(el.getAnimations().filter((a) => a.playState === 'running').length)),
        ),
    )
    return { shift: moved - box.x, running }
  }
  // Forward follows the page direction: left in LTR, right in RTL.
  const rtl = await page.evaluate(() => document.dir === 'rtl')
  const [ahead, behind] = rtl ? [width * 0.3, width * 0.8] : [width * 0.8, width * 0.3]
  // Toward tomorrow: no move while dragging, and no slide-in replayed after letting go.
  expect(await drag(ahead, behind)).toEqual({ shift: 0, running: 0 })
  await expect(page.locator('.swipe-cue')).toHaveCount(0)
  // Toward yesterday the body still trails the finger (and the day then steps back).
  expect(Math.abs((await drag(behind, ahead)).shift)).toBeGreaterThan(10)
  await expect(page.getByRole('button', { name: t('backToToday') })).toBeVisible()
})

test('diary weight precedes meals and the date stays visible while scrolling', async ({ signedIn: page }) => {
  await expect(page.locator('.day-weight + .meal')).toHaveCount(1)
  await page.locator('.app').evaluate((el) => {
    el.scrollTop = 200
  })
  const header = page.locator('.date-nav')
  await expect.poll(() => header.evaluate((el) => el.getBoundingClientRect().top)).toBe(0)
  const weight = page.locator('.day-weight')
  await weight.evaluate((el) => el.scrollIntoView({ block: 'start' }))
  const bottom = await header.evaluate((el) => el.getBoundingClientRect().bottom)
  expect(await weight.evaluate((el) => el.getBoundingClientRect().top)).toBeGreaterThanOrEqual(Math.floor(bottom))
})
