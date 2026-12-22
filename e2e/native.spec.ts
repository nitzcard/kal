import { expect, HUMMUS, openAddFood, t, test } from './fixtures'

test("the phone's Back closes the amount page, then the sheet, and stays on the diary", async ({ signedIn: page }) => {
  const sheet = await openAddFood(page)
  await sheet.getByRole('searchbox').fill('חומוס')
  await sheet.getByRole('button', { name: new RegExp(`^${HUMMUS.name}`) }).click()
  await expect(sheet.getByRole('button', { name: t('add'), exact: true })).toBeVisible()

  await page.goBack()
  await expect(sheet.getByRole('button', { name: t('add'), exact: true })).toBeHidden()
  await expect(sheet.getByRole('searchbox')).toHaveValue('חומוס')

  await page.goBack()
  await expect(sheet).toBeHidden()
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('heading', { level: 1, name: t('navDiary') })).toBeVisible()
})

test('a sheet closed with × leaves no extra Back step behind', async ({ signedIn: page }) => {
  await page
    .getByRole('navigation')
    .getByRole('link', { name: t('navSettings') })
    .click()
  await expect(page).toHaveURL(/\/settings$/)
  await page
    .getByRole('navigation')
    .getByRole('link', { name: t('navDiary') })
    .click()
  const sheet = await openAddFood(page)
  await sheet
    .getByRole('button', { name: t('close') })
    .first()
    .click()
  await expect(sheet).toBeHidden()
  // One Back goes to the page before, not to an empty step where the sheet was.
  await page.goBack()
  await expect(page).toHaveURL(/\/settings$/)
})

test('a long press on a control selects nothing and opens no browser menu', async ({ signedIn: page }) => {
  const link = page.getByRole('navigation').getByRole('link', { name: t('navStats') })
  const result = await link.evaluate((el) => {
    const menu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
    el.dispatchEvent(menu)
    return { menuCancelled: menu.defaultPrevented, select: getComputedStyle(el).userSelect }
  })
  expect(result).toEqual({ menuCancelled: true, select: 'none' })
})

test('a mouse drags a sheet by its header only', async ({ signedIn: page }) => {
  const sheet = await openAddFood(page)
  const drag = async (y: number) => {
    const box = await sheet.boundingBox()
    if (!box) throw new Error('not on screen')
    await page.mouse.move(box.x + box.width / 2, box.y + y)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2, box.y + y + 180, { steps: 5 })
    await page.mouse.up()
  }
  await drag(300)
  await expect(sheet).toBeVisible()
  await drag(30)
  await expect(sheet).toBeHidden()
})
