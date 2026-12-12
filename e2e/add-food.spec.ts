import { addHummus, EGGS, expect, HUMMUS, openAddFood, t, test } from './fixtures'

test('search a food, add it, and see it in the diary', async ({ signedIn: page }) => {
  const sheet = await addHummus(page)
  await expect(sheet.getByRole('status').filter({ hasText: HUMMUS.name })).toBeVisible()
  await sheet
    .getByRole('button', { name: t('close') })
    .first()
    .click()

  const main = page.getByRole('main')
  await expect(main.getByRole('button', { name: new RegExp(`^${HUMMUS.name}`) })).toBeVisible()
  await expect(main.getByText('1,750')).toBeVisible()

  // Still there after a reload: it was saved to the server.
  await page.reload()
  await expect(page.getByRole('main').getByRole('button', { name: new RegExp(`^${HUMMUS.name}`) })).toBeVisible()
})

test('edit and remove an added food from its chip', async ({ signedIn: page }) => {
  const sheet = await addHummus(page)
  const row = sheet.getByRole('button', { name: `${t('editEntry')}: ${HUMMUS.name}` })

  await row.click()
  const edit = page.getByRole('dialog', { name: t('editEntry') })
  await edit.getByRole('textbox', { name: t('calories') }).fill('300')
  await edit.getByRole('button', { name: t('save') }).click()
  await expect(edit).toBeHidden()
  await expect(row).toContainText('300')

  await sheet.getByRole('button', { name: t('removeFood', { name: HUMMUS.name }), exact: true }).click()
  await expect(row).toBeHidden()
  await sheet
    .getByRole('button', { name: t('close') })
    .first()
    .click()
  await expect(page.getByRole('main').getByRole('button', { name: new RegExp(`^${HUMMUS.name}`) })).toBeHidden()
})

test('Close at the bottom closes the sheet and keeps what was added', async ({ signedIn: page }) => {
  const sheet = await addHummus(page)
  await sheet
    .getByRole('button', { name: t('close'), exact: true })
    .last()
    .click()
  await expect(sheet).toBeHidden()
  await expect(page.getByRole('main').getByRole('button', { name: new RegExp(`^${HUMMUS.name}`) })).toBeVisible()
})

test('describe a meal, let the AI estimate it, and add it', async ({ signedIn: page }) => {
  const sheet = await openAddFood(page)
  await sheet.getByRole('tab', { name: t('tabAi') }).click()
  await sheet.getByRole('textbox', { name: t('aiLabel') }).fill('2 ביצים מקושקשות')
  await sheet.getByRole('button', { name: t('aiEstimate') }).click()
  await expect(sheet.getByRole('checkbox', { name: EGGS.name })).toBeChecked()
  await sheet.getByRole('button', { name: new RegExp(`^${t('aiAddSelected', { n: 1 })}`) }).click()
  await expect(sheet.getByRole('button', { name: `${t('editEntry')}: ${EGGS.name}` })).toBeVisible()
})

test('the barcode button is on the search tab and opens the scanner', async ({ signedIn: page }) => {
  const sheet = await openAddFood(page)
  const scan = sheet.getByRole('button', { name: t('scan') })
  await expect(scan).toBeVisible()
  await scan.click()
  await expect(page.getByRole('dialog', { name: t('scan') })).toBeVisible()
})

test('an empty Open Food Facts answer shows no section', async ({ signedIn: page }) => {
  const sheet = await openAddFood(page)
  await sheet.getByRole('searchbox').fill('חומוס')
  await expect(sheet.getByRole('button', { name: new RegExp(`^${HUMMUS.name}`) })).toBeVisible()
  await expect(sheet.getByRole('heading', { name: t('tzameret') })).toBeVisible()
  await expect(sheet.getByText(t('searching', { src: t('online') }))).toBeHidden({ timeout: 10_000 })
  await expect(sheet.getByRole('heading', { name: t('online') })).toBeHidden()
  await expect(sheet.getByText(t('noResults'))).toBeHidden()
})

test('the same food added again is one chip with ×N, on one short line', async ({ signedIn: page }) => {
  const sheet = await addHummus(page)
  const chips = sheet.getByRole('button', { name: `${t('editEntry')}: ${HUMMUS.name}` })
  // Tapping the food's history row adds the same portion again.
  const again = sheet.getByRole('button', { name: new RegExp(`^${HUMMUS.name} .*·`) })
  for (let i = 2; i <= 4; i++) {
    await again.click()
    await expect(chips).toContainText(`×${i}`)
  }
  await expect(chips).toHaveCount(1)
  const list = sheet.locator('.added-list')
  expect((await list.boundingBox())!.height).toBeLessThanOrEqual(40)
  await expect(chips.first()).toBeInViewport({ ratio: 1 })
})

test('a long food name in history never makes the list wider than the sheet', async ({ signedIn: page }) => {
  const long = `${HUMMUS.name} עם טחינה, שמן זית, פפריקה וגרגרי חומוס שלמים`
  const sheet = await addHummus(page)
  await sheet.getByRole('button', { name: `${t('editEntry')}: ${HUMMUS.name}` }).click()
  const edit = page.getByRole('dialog', { name: t('editEntry') })
  await edit.getByRole('textbox', { name: t('name') }).fill(long)
  await edit.getByRole('button', { name: t('save') }).click()
  await expect(edit).toBeHidden()
  await expect(sheet.getByRole('button', { name: new RegExp(`^${long}`) })).toBeVisible()
  const list = sheet.locator('.food-list')
  expect(await list.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
  await expect(sheet.getByRole('button', { name: t('removeFromHistory') }).first()).toBeInViewport({ ratio: 1 })
})

test('+1 in Edit entry logs one more: one chip and one diary row with ×2', async ({ signedIn: page }) => {
  const sheet = await addHummus(page)
  const chip = sheet.getByRole('button', { name: `${t('editEntry')}: ${HUMMUS.name}` })
  await chip.click()
  await page
    .getByRole('dialog', { name: t('editEntry') })
    .getByRole('button', { name: t('addOneMore') })
    .click()
  await expect(chip).toHaveCount(1)
  await expect(chip).toContainText('×2')
  await sheet
    .getByRole('button', { name: t('close') })
    .first()
    .click()
  const row = page.getByRole('main').getByRole('button', { name: new RegExp(`^${HUMMUS.name}`) })
  await expect(row).toHaveCount(1)
  await expect(row).toContainText('×2')
  await expect(row).toContainText('500')
})

test('a search result opens the amount as its own page; back returns to the results', async ({
  signedIn: page,
}, info) => {
  const sheet = await openAddFood(page)
  await sheet.getByRole('searchbox').fill('חומוס')
  await sheet
    .getByRole('button', { name: new RegExp(`^${HUMMUS.name}`) })
    .first()
    .click()
  await expect(sheet.getByRole('heading', { name: HUMMUS.name })).toBeVisible()
  await expect(sheet.getByRole('tab')).toHaveCount(0)
  await expect(sheet.getByRole('radiogroup', { name: t('meal') })).toBeHidden()
  await expect(sheet.getByRole('button', { name: t('add'), exact: true })).toBeInViewport({ ratio: 1 })
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${info.project.name}-amount.png` })
  await sheet.getByRole('button', { name: t('backToSearch') }).click()
  await expect(sheet.getByRole('searchbox')).toHaveValue('חומוס')
  await expect(sheet.getByRole('button', { name: new RegExp(`^${HUMMUS.name}`) }).first()).toBeVisible()
})
