import { ANSWER, expect, t, test } from './fixtures'

test('ask the AI a question and get an answer', async ({ signedIn: page }) => {
  await page
    .getByRole('navigation')
    .getByRole('link', { name: t('askNav') })
    .click()
  await expect(page.getByRole('heading', { level: 1, name: t('askPanelTitle') })).toBeVisible()
  const send = page.getByRole('button', { name: t('askSend') })
  await expect(send).toBeDisabled()
  await page.getByRole('textbox', { name: t('askLabel') }).fill('כמה חלבון אכלתי היום?')
  await send.click()
  await expect(page.getByText(ANSWER)).toBeVisible()
})
