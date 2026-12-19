import { expect, t, test } from './fixtures'

test('a weigh-in keeps two decimals (60.75 is not rounded to 60.8)', async ({ signedIn: page }) => {
  await page
    .getByRole('navigation')
    .getByRole('link', { name: t('navWeight') })
    .click()
  await page.getByRole('textbox', { name: t('weightTitle') }).fill('60.75')
  await page.getByRole('button', { name: t('save'), exact: true }).click()
  const history = page.locator('.weight-list')
  await expect(history).toContainText('60.75')
  await page.reload()
  await expect(history).toContainText('60.75')
})
