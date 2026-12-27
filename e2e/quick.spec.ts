import { addHummus, expect, t, test } from './fixtures'

test('dark mode in one tap from the floating buttons', async ({ signedIn: page }) => {
  const html = page.locator('html')
  await page.getByRole('button', { name: t('toDarkMode') }).click()
  await expect(html).toHaveAttribute('data-theme', 'dark')
  await page.getByRole('button', { name: t('toLightMode') }).click()
  await expect(html).toHaveAttribute('data-theme', 'light')
})

test('feedback from the floating buttons, with a screenshot of the screen under it', async ({ signedIn: page }) => {
  let sent: unknown = null
  await page.route('**/api/feedback', async (route) => {
    sent = route.request().postDataJSON()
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
  expect(sent).toMatchObject({ screenshot: expect.stringMatching(/^data:image\/jpeg;base64,/) })
})

test('the diary stays on the day it showed after a reload', async ({ signedIn: page }) => {
  await page.getByRole('button', { name: t('prevDay') }).click()
  await addHummus(page)
  await page.reload()
  await expect(page.getByRole('button', { name: t('backToToday') })).toBeVisible()
})

test('a failed feedback send says why, inside the sheet', async ({ signedIn: page }) => {
  await page.route('**/api/feedback', (route) => route.fulfill({ status: 503, json: { error: 'github refused' } }))
  await page.getByRole('button', { name: t('feedback') }).click()
  const sheet = page.getByRole('dialog', { name: t('feedback') })
  await sheet.getByRole('textbox').fill('hello')
  await sheet.getByRole('button', { name: t('feedbackSend') }).click()
  const error = sheet.getByRole('alert')
  await expect(error).toHaveText(t('feedbackToken'))
  await expect(error).toBeInViewport()
  // Offline: another reason.
  await page.route('**/api/feedback', (route) => route.abort())
  await sheet.getByRole('button', { name: t('feedbackSend') }).click()
  await expect(error).toHaveText(t('feedbackOffline'))
  // Typing again clears it.
  await sheet.getByRole('textbox').fill('hello again')
  await expect(error).toBeHidden()
})

test.describe('updates', () => {
  // The service worker would fetch the page itself, past the test's route.
  test.use({ serviceWorkers: 'block' })

  test('an open app reloads itself for a new deploy and says so', async ({ signedIn: page }) => {
    // The site now answers with a page whose entry file has another name, as after a deploy.
    await page.route('**/?u=*', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: '<script type="module" src="/assets/index-NEWBUILD1.js"></script>',
      }),
    )
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await expect(page.getByText(t('appUpdated'))).toBeVisible({ timeout: 15_000 })
  })
})

test('pasting an image previews it and sends it with the feedback', async ({ signedIn: page }) => {
  let sent: unknown
  await page.route('**/api/feedback', async (route) => {
    sent = route.request().postDataJSON()
    await route.fulfill({ status: 201, json: { issue: 1 } })
  })
  await page.getByRole('button', { name: t('feedback') }).click()
  const sheet = page.getByRole('dialog', { name: t('feedback') })
  const field = sheet.getByRole('textbox')
  await field.fill('See image')
  await field.evaluate(async (el) => {
    const canvas = document.createElement('canvas')
    canvas.width = 1600
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve))
    if (!blob) throw new Error('missing image')
    const clipboardData = new DataTransfer()
    clipboardData.items.add(new File([blob], 'image.png', { type: blob.type }))
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }))
  })
  const image = sheet.getByRole('img', { name: t('screenshot') })
  await expect(image).toHaveJSProperty('naturalWidth', 1200)
  const screenshot = await image.getAttribute('src')
  await sheet.getByRole('button', { name: t('feedbackSend') }).click()
  await expect(sheet).toBeHidden()
  expect(sent).toMatchObject({ message: 'See image', screenshot })
})

test('feedback leaves text paste alone and reports unreadable images inside the sheet', async ({ signedIn: page }) => {
  await page.getByRole('button', { name: t('feedback') }).click()
  const sheet = page.getByRole('dialog', { name: t('feedback') })
  const field = sheet.getByRole('textbox')
  await field.fill('Keep this')
  for (const withImage of [false, true]) {
    const allowed = await field.evaluate((el, includeImage) => {
      const clipboardData = new DataTransfer()
      clipboardData.setData('text/plain', 'more text')
      if (includeImage) clipboardData.items.add(new File(['invalid'], 'bad.png', { type: 'image/png' }))
      return el.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }))
    }, withImage)
    expect(allowed).toBe(true)
  }
  await expect(sheet.getByRole('alert')).toHaveText(t('pasteImageFailed'))
  await expect(sheet.getByRole('checkbox')).not.toBeChecked()
  await expect(sheet.getByRole('button', { name: t('feedbackSend') })).toBeEnabled()
})
