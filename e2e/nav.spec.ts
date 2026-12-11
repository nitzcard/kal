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
