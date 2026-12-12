import { expect, t, test } from './fixtures'

const NOTE = 'רעב פחות היום, התמודדתי יפה'

test('write the thoughts for the day; they are saved and stay with that day', async ({ signedIn: page }) => {
  const box = page.getByRole('textbox', { name: t('thoughtsTitle') })
  await box.fill(NOTE)
  // Saved once typing pauses; the reload below would lose anything that wasn't.
  await expect
    .poll(async () => (await (await page.request.get('/api/diary')).json()).notes as unknown)
    .toEqual([expect.objectContaining({ text: NOTE })])

  await page.reload()
  await expect(box).toHaveValue(NOTE)

  // Another day has its own, empty box; coming back shows the note again.
  await page.getByRole('button', { name: t('prevDay') }).click()
  await expect(box).toHaveValue('')
  await page.getByRole('button', { name: t('nextDay') }).click()
  await expect(box).toHaveValue(NOTE)
})
