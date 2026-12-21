import { expect, openAddFood, t, test } from './fixtures'

/** Where the field's cursor stands, and which way the field runs. */
const caret = (el: HTMLElement) => ({
  at: el instanceof HTMLInputElement ? el.selectionStart : null,
  dir: getComputedStyle(el).direction,
})

test('Hebrew: a tap on the empty part of a number field puts the cursor after the number', async ({
  signedIn: page,
}) => {
  const field = page.getByRole('textbox', { name: t('weightTitle') })
  await field.fill('70.5')
  await field.blur()
  const box = (await field.boundingBox())!
  // The number sits on the right; this is the empty space to its left.
  await field.click({ position: { x: box.width * 0.45, y: box.height / 2 } })
  await expect(field).toBeFocused()
  expect((await field.evaluate(caret)).at).toBe(4)
  await page.keyboard.press('Backspace')
  await page.keyboard.type('8')
  await expect(field).toHaveValue('70.8')
})

test('Hebrew: a search that starts with a number stays right to left while it is typed', async ({ signedIn: page }) => {
  const sheet = await openAddFood(page)
  const search = sheet.getByRole('searchbox')
  await search.focus()
  for (const [typed, at] of [
    ['200', 3],
    [' גרם עוף', 11],
  ] as const) {
    await page.keyboard.type(typed)
    expect(await search.evaluate(caret)).toEqual({ at, dir: 'rtl' })
  }
  await page.keyboard.press('Backspace')
  await expect(search).toHaveValue('200 גרם עו')
})
