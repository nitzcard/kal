import { addHummus, expect, t, test } from './fixtures'

test('dark mode in one tap from the top corner', async ({ signedIn: page }) => {
  const html = page.locator('html')
  await page.getByRole('button', { name: t('toDarkMode') }).click()
  await expect(html).toHaveAttribute('data-theme', 'dark')
  await page.getByRole('button', { name: t('toLightMode') }).click()
  await expect(html).toHaveAttribute('data-theme', 'light')
})

test('feedback from the top corner, with a screenshot of the screen under it', async ({ signedIn: page }) => {
  let sent: Record<string, unknown> | null = null
  await page.route('**/api/feedback', async (route) => {
    sent = route.request().postDataJSON() as Record<string, unknown>
    await route.fulfill({ status: 201, json: { issue: 1 } })
  })
  await page.goto('/stats')
  await page.getByRole('button', { name: t('feedback') }).click()
  const sheet = page.getByRole('dialog', { name: t('feedback') })
  await sheet.getByRole('textbox').fill('the chart is cut')
  await sheet.getByText(t('attachScreenshot')).click()
  await expect(sheet.getByRole('img', { name: t('screenshot') })).toBeVisible({ timeout: 15_000 })
  await sheet.getByRole('button', { name: t('feedbackSend') }).click()
  await expect(sheet).toBeHidden()
  await expect(page.getByText(t('feedbackThanks'))).toBeVisible()
  expect(sent).toMatchObject({ message: 'the chart is cut', page: '/stats' })
  expect(String(sent!['screenshot'])).toMatch(/^data:image\/jpeg;base64,/)
})

test('the diary stays on the day it showed after a reload', async ({ signedIn: page }) => {
  await page.getByRole('button', { name: t('prevDay') }).click()
  await addHummus(page)
  await page.reload()
  await expect(page.getByRole('button', { name: t('backToToday') })).toBeVisible()
})
