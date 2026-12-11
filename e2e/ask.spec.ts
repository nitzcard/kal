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

test('on a phone the keyboard hides the nav and the input rests on it', async ({ signedIn: page, isMobile }) => {
  test.skip(!isMobile, 'phones only')
  const nav = page.getByRole('navigation')
  await nav.getByRole('link', { name: t('askNav') }).click()
  const box = page.getByRole('textbox', { name: t('askLabel') })
  await box.focus()
  await expect(nav).toBeVisible() // a focused field alone (no keyboard) keeps the nav
  // The keyboard opens: Android shrinks the page to the area above it (interactive-widget=resizes-content).
  const size = page.viewportSize()!
  await page.setViewportSize({ width: size.width, height: Math.round(size.height * 0.55) })
  await expect(nav).toBeHidden()
  const bottom = await box.evaluate((el) => el.getBoundingClientRect().bottom)
  expect(bottom).toBeGreaterThan(size.height * 0.55 - 40)
  expect(bottom).toBeLessThanOrEqual(size.height * 0.55)
  await box.blur()
  await page.setViewportSize(size)
  await expect(nav).toBeVisible()
})

test('a failed answer shows a plain message above the input, not under it', async ({ signedIn: page }) => {
  const long = 'שורה ארוכה של תשובה. '.repeat(120)
  await page.route('https://text.pollinations.ai/**', (route) =>
    route.fulfill({ json: { choices: [{ message: { content: long } }] } }),
  )
  await page
    .getByRole('navigation')
    .getByRole('link', { name: t('askNav') })
    .click()
  const box = page.getByRole('textbox', { name: t('askLabel') })
  await box.fill('איך היה היום?')
  await box.press('Enter')
  await expect(page.getByText(long.trim())).toBeVisible()
  await page.route('https://text.pollinations.ai/**', (route) => route.abort('failed'))
  await box.fill('ומה עם מחר?')
  await box.press('Enter')
  const error = page.getByRole('alert')
  await expect(error).toHaveText(t('errorNetwork'))
  await box.blur()
  await expect(async () => {
    const e = (await error.boundingBox())!
    const input = (await box.boundingBox())!
    expect(e.y + e.height).toBeLessThanOrEqual(input.y)
    expect(e.y).toBeGreaterThanOrEqual(0)
  }).toPass()
})
