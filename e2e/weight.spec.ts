import { expect, t, test } from './fixtures'

test('a weigh-in is typed in the diary, keeps two decimals, and is listed on Progress', async ({ signedIn: page }) => {
  const kg = page.getByRole('textbox', { name: t('weightTitle') })
  await kg.fill('60.75')
  await kg.press('Enter') // Enter saves and closes the keyboard: no Save button
  await expect(kg).not.toBeFocused()
  await page.reload()
  await expect(kg).toHaveValue('60.75')

  await page
    .getByRole('navigation')
    .getByRole('link', { name: t('navStats') })
    .click()
  await page.getByRole('button', { name: new RegExp(`^${t('history')}`) }).click()
  await expect(page.locator('.weight-list')).toContainText('60.75')
})

test('an old /weight link opens Progress', async ({ signedIn: page }) => {
  await page.goto('/weight')
  await expect(page).toHaveURL(/\/stats$/)
  await expect(page.getByRole('heading', { level: 1, name: t('navStats') })).toBeVisible()
})
