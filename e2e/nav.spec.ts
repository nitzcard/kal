import { expect, t, test } from './fixtures'

test('Settings is the last item in the navigation', async ({ signedIn: page }) => {
  const links = page.getByRole('navigation').getByRole('link')
  await expect(links.last()).toHaveAccessibleName(t('navSettings'))
})

test('every tab opens its page', async ({ signedIn: page }) => {
  const nav = page.getByRole('navigation')
  for (const key of ['navWeight', 'navStats', 'navResearch', 'askNav', 'navSettings', 'navDiary'] as const) {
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

test('the round quick buttons keep off the navigation and sit right above the + button', async ({ signedIn: page }) => {
  const overlap = (a: { x: number; y: number; width: number; height: number }, b: typeof a) =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
  const nav = await page.getByRole('navigation').boundingBox()
  const fab = await page.getByRole('button', { name: t('addFood'), exact: true }).boundingBox()
  const theme = await page.locator('.quick').boundingBox()
  expect(nav && fab && theme).toBeTruthy()
  if (!nav || !fab || !theme) return
  // On a phone the bar runs along the bottom and the pair floats above it; beside a side bar they keep out of it.
  expect(overlap(theme, nav)).toBe(false)
  expect(theme.y + theme.height).toBeLessThanOrEqual(fab.y)
  expect(Math.abs(theme.x + theme.width / 2 - (fab.x + fab.width / 2))).toBeLessThan(2)
})
