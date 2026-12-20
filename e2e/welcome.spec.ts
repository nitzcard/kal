import { expect, t, test } from './fixtures'

test.use({ welcomed: false })

test('a first-time visitor gets the welcome once, in Hebrew, and can switch it to English', async ({ page }) => {
  await page.goto('/research')
  const sheet = page.getByRole('dialog', { name: t('welcomeTitle') })
  await expect(sheet).toBeVisible()
  await expect(sheet.getByText(t('welcomeMcpHead'))).toBeVisible()
  await expect(sheet.getByText(t('welcomeKeyHead'))).toBeVisible()
  // The whole sheet fits on the screen, its button within reach.
  const start = sheet.getByRole('button', { name: t('welcomeStart') })
  await expect(start).toBeInViewport({ ratio: 1 })
  await sheet.getByRole('button', { name: 'English' }).click()
  const en = page.getByRole('dialog', { name: 'What is Kal?' })
  await expect(en).toBeVisible()
  await en.getByRole('button', { name: 'Let’s start' }).click()
  await expect(en).toBeHidden()
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Research' })).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})
