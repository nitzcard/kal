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
  // Hebrew: the person's own message sits at the line start (right), like a native chat.
  const mine = (await page.getByText('כמה חלבון אכלתי היום?').boundingBox())!
  const answer = (await page.getByText(ANSWER).boundingBox())!
  expect(mine.x + mine.width).toBeCloseTo(answer.x + answer.width, -1)
})

test('Ask AI keeps the conversation until it is cleared', async ({ signedIn: page }) => {
  const nav = page.getByRole('navigation')
  const ask = nav.getByRole('link', { name: t('askNav') })
  const box = page.getByRole('textbox', { name: t('askLabel') })
  const first = 'כמה סיבים אכלתי היום?'
  await ask.click()
  await box.fill(first)
  await box.press('Enter')
  await expect(page.getByText(ANSWER)).toBeVisible()

  await nav.getByRole('link', { name: t('navDiary') }).click()
  await ask.click()
  await expect(page.getByText(ANSWER)).toBeVisible()
  await page.reload()
  await expect(page.getByText(first)).toBeVisible()
  await expect(page.getByText(ANSWER)).toBeVisible()

  await box.fill('ומה לגבי אתמול?')
  const request = page.waitForRequest('**/api/ai')
  await box.press('Enter')
  expect((await request).postData()).toContain(first)
  await expect(page.getByText(ANSWER)).toHaveCount(2)

  const clear = page.getByRole('button', { name: t('askClear') })
  const dialog = page.getByRole('alertdialog', { name: t('askClear') })
  await clear.click()
  await dialog.getByRole('button', { name: t('cancel') }).click()
  await expect(page.getByText(first)).toBeVisible()

  // A pending answer in one tab cannot restore the chat cleared in another.
  const other = await page.context().newPage()
  await other.goto(page.url())
  await expect(other.getByText(first)).toBeVisible()
  await page.route(
    '**/api/ai',
    async (route) => {
      await other.getByText(t('askOpenHint')).waitFor()
      await route.fulfill({ json: { choices: [{ message: { content: 'Delayed reply' } }] } })
    },
    { times: 1 },
  )
  await box.fill('אפשר לבדוק גם את השבוע?')
  const pending = page.waitForRequest('**/api/ai')
  await box.press('Enter')
  await pending
  const response = page.waitForResponse('**/api/ai')
  await other.getByRole('button', { name: t('askClear') }).click()
  await other
    .getByRole('alertdialog', { name: t('askClear') })
    .getByRole('button', { name: t('askClear') })
    .click()
  await response
  await expect(page.getByText(t('askOpenHint'))).toBeVisible()
  await expect(page.getByText('Delayed reply')).toHaveCount(0)
  await other.close()

  await page.reload()
  await expect(page.getByText(t('askOpenHint'))).toBeVisible()
  await expect(page.getByText(first)).toHaveCount(0)
  await expect(page.getByText(ANSWER)).toHaveCount(0)
  await box.fill('מה אכלתי היום?')
  const fresh = page.waitForRequest('**/api/ai')
  await box.press('Enter')
  expect((await fresh).postData()).not.toContain(first)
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
  // The whole question box counts: the textarea with the provider and tools chips under it.
  const bottom = await box.evaluate((el) => el.closest('form')!.getBoundingClientRect().bottom)
  expect(bottom).toBeGreaterThan(size.height * 0.55 - 40)
  expect(bottom).toBeLessThanOrEqual(Math.round(size.height * 0.55))
  await box.blur()
  await page.setViewportSize(size)
  await expect(nav).toBeVisible()
})

test('a failed answer shows a plain message above the input, not under it', async ({ signedIn: page }) => {
  const long = 'שורה ארוכה של תשובה. '.repeat(120)
  await page.route('**/api/ai', (route) => route.fulfill({ json: { choices: [{ message: { content: long } }] } }))
  await page
    .getByRole('navigation')
    .getByRole('link', { name: t('askNav') })
    .click()
  const box = page.getByRole('textbox', { name: t('askLabel') })
  await box.fill('איך היה היום?')
  await box.press('Enter')
  await expect(page.getByText(long.trim())).toBeVisible()
  await page.route('**/api/ai', (route) => route.abort('failed'))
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

test('Shift+Enter starts a new line in the question, Enter sends it', async ({ signedIn: page }) => {
  await page
    .getByRole('navigation')
    .getByRole('link', { name: t('askNav') })
    .click()
  const box = page.getByRole('textbox', { name: t('askLabel') })
  const oneLine = (await box.boundingBox())!.height
  await box.pressSequentially('שורה ראשונה')
  await box.press('Shift+Enter')
  await box.pressSequentially('שורה שנייה')
  await expect(box).toHaveValue('שורה ראשונה\nשורה שנייה')
  expect((await box.boundingBox())!.height).toBeGreaterThan(oneLine) // the box grows with the text
  await box.press('Enter')
  await expect(box).toHaveValue('')
  await expect(page.getByText(ANSWER)).toBeVisible()
  expect((await box.boundingBox())!.height).toBe(oneLine)
})
