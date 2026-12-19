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
