import { expect, t, test } from './fixtures'

const title = (name: string) => ({ level: 1 as const, name })

test('pages have plain paths: the nav moves between them and a reload stays put', async ({ signedIn: page }) => {
  const nav = page.getByRole('navigation', { name: t('navMain') })
  await nav.getByRole('link', { name: t('navWeight') }).click()
  await expect(page).toHaveURL(/\/weight$/)
  await expect(page.getByRole('heading', title(t('navWeight')))).toBeVisible()

  await page.reload() // the server answers /weight with the app
  await expect(page.getByRole('heading', title(t('navWeight')))).toBeVisible()

  await page.goBack()
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('heading', title(t('navDiary')))).toBeVisible()
})

test('an old #/ link opens the same page at its plain path', async ({ signedIn: page }) => {
  await page.goto('/#/settings')
  await expect(page).toHaveURL(/\/settings$/)
  await expect(page.getByRole('heading', title(t('navSettings')))).toBeVisible()
})

test('a direct link to a page and to the docs viewer works', async ({ signedIn: page }) => {
  await page.goto('/stats')
  await expect(page.getByRole('heading', title(t('navStats')))).toBeVisible()

  await page.goto('/docs/SOURCES')
  await expect(page.getByRole('heading', { level: 1, name: 'docs/SOURCES.md' })).toBeVisible()
  await page.goto('/#/docs/docs/SOURCES.md') // an old hash link to a file that moved
  await expect(page).toHaveURL(/\/docs\/SOURCES$/)
})
