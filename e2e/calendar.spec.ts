import { addHummus, expect, t, test } from './fixtures'

test('the calendar icon opens a month view that marks days with food and jumps to a day', async ({
  signedIn: page,
}) => {
  const sheet = await addHummus(page)
  await sheet
    .getByRole('button', { name: t('close'), exact: true })
    .last()
    .click()
  await expect(sheet).toBeHidden()

  // From yesterday, the calendar shows today's dot; picking it comes back to today.
  await page.getByRole('button', { name: t('prevDay') }).click()
  await expect(page.getByRole('button', { name: t('backToToday') })).toBeVisible()
  const title = page.locator('.date-title')
  await expect(title.locator('.date-cal svg')).toBeVisible()
  await title.click()
  const grid = page.getByRole('grid')
  await expect(grid).toBeVisible()
  const dot = grid.getByTestId('day-dot')
  // Yesterday may be in last month: today's dot is then one month on.
  if ((await dot.count()) === 0) await page.locator('[slot="next"]').click()
  await expect(dot).toHaveCount(1)
  await dot.locator('..').click()
  await expect(grid).toBeHidden()
  await expect(page.getByRole('button', { name: t('backToToday') })).toBeHidden()
})
