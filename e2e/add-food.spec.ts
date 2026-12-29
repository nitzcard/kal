import type { Page } from '@playwright/test'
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
  // The ring shows what was eaten, next to TDEE; there is no calorie target or "remaining".
  await expect(main.locator('.ring-label')).toContainText(String(HUMMUS.kcal))
  await expect(main.getByText(t('tdee'), { exact: true })).toBeVisible()

  // Still there after a reload: it was saved to the server.
  await page.reload()
  await expect(page.getByRole('main').getByRole('button', { name: new RegExp(`^${HUMMUS.name}`) })).toBeVisible()
})

test('view read-only details and remove an added food from its chip', async ({ signedIn: page }) => {
  const sheet = await addHummus(page)
  const row = sheet.getByRole('button', { name: `${t('foodDetails')}: ${HUMMUS.name}` })

  await row.click()
  const details = page.getByRole('dialog', { name: t('foodDetails') })
  await expect(details).toContainText(HUMMUS.name)
  await expect(details).toContainText(String(HUMMUS.kcal))
  await expect(details.getByRole('textbox')).toHaveCount(0)
  await expect(details.getByRole('button', { name: t('save') })).toHaveCount(0)
  await details.getByRole('button', { name: t('close') }).click()
  await expect(details).toBeHidden()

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
  await expect(sheet.getByRole('button', { name: `${t('foodDetails')}: ${EGGS.name}` })).toBeVisible()
})

test('the barcode button is on the search tab and opens the scanner', async ({ signedIn: page }) => {
  const sheet = await openAddFood(page)
  const scan = sheet.getByRole('button', { name: t('scan') })
  await expect(scan).toBeVisible()
  const box = sheet.getByRole('searchbox')
  await box.fill('soy')
  await expect(scan).toBeVisible()
  await sheet.getByRole('button', { name: t('clearField', { label: t('searchLabel') }) }).click()
  await expect(box).toHaveValue('')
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
  const chips = sheet.getByRole('button', { name: `${t('foodDetails')}: ${HUMMUS.name}` })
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

test("an added chip's info icon sits by its ×, both in circles, and hover and ripple cover the whole chip", async ({
  signedIn: page,
}) => {
  const sheet = await addHummus(page)
  const details = sheet.getByRole('button', { name: `${t('foodDetails')}: ${HUMMUS.name}` })
  const remove = sheet.getByRole('button', { name: t('removeFood', { name: HUMMUS.name }), exact: true })
  const chip = sheet.locator('.added-chip')
  // The info icon and the × each sit in a circle, side by side at the chip's end, clear of the calories.
  const icon = (await details.locator('.added-circle').boundingBox())!
  const x = (await remove.locator('.added-circle').boundingBox())!
  const kcal = (await details.locator('.added-kcal').boundingBox())!
  const rtl = (await page.locator('html[dir="rtl"]').count()) > 0
  const apart = (a: typeof x, b: typeof x) => (rtl ? a.x - (b.x + b.width) : b.x - (a.x + a.width))
  expect(icon.width).toBe(icon.height)
  expect(apart(icon, x)).toBeGreaterThanOrEqual(0)
  expect(apart(icon, x)).toBeLessThanOrEqual(6)
  expect(apart(kcal, icon)).toBeGreaterThanOrEqual(8)

  // Hovering either half lights the whole chip.
  const plain = await chip.evaluate((el) => getComputedStyle(el).backgroundColor)
  await remove.hover()
  const lit = await chip.evaluate((el) => getComputedStyle(el).backgroundColor)
  expect(lit).not.toBe(plain)
  await details.hover()
  await details.locator('.added-circle').hover()
  await expect(details.locator('.added-circle')).toHaveCSS('background-color', lit)
  expect(await chip.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(lit)

  // A press on the details half ripples across the whole chip, not only that button.
  await slowRipples(page)
  const box = (await details.boundingBox())!
  const at = {
    pointerId: 1,
    pointerType: 'mouse',
    isPrimary: true,
    button: 0,
    buttons: 1,
    width: 1,
    height: 1,
    pressure: 0.5,
  }
  const layer = chip.locator('> .ripple-layer')
  await expect(async () => {
    await details.dispatchEvent('pointercancel', at)
    await details.dispatchEvent('pointerdown', { ...at, clientX: box.x + 10, clientY: box.y + box.height / 2 })
    await expect(layer.first()).toBeAttached({ timeout: 500 })
  }).toPass()
  // Inside the chip's 1px border, so 2px short of its outer width.
  expect((await layer.first().boundingBox())!.width).toBeGreaterThan((await chip.boundingBox())!.width - 3)
  await details.dispatchEvent('pointercancel', at)
})

test('a long food name in history never makes the list wider than the sheet', async ({ signedIn: page }) => {
  const long = `${HUMMUS.name} עם טחינה, שמן זית, פפריקה וגרגרי חומוס שלמים`
  const sheet = await openAddFood(page)
  await sheet.getByRole('tab', { name: t('tabManual') }).click()
  await sheet.getByRole('textbox', { name: t('name') }).fill(long)
  await sheet.getByRole('textbox', { name: t('calories') }).fill(String(HUMMUS.kcal))
  await sheet.getByRole('button', { name: t('save') }).click()
  await sheet.getByRole('tab', { name: t('tabSearch') }).click()
  await expect(sheet.getByRole('button', { name: new RegExp(`^${long}`) })).toBeVisible()
  const list = sheet.locator('.food-list')
  expect(await list.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
  await expect(sheet.getByRole('button', { name: t('removeFromHistory') }).first()).toBeInViewport({ ratio: 1 })
})

test('+1 in Food details logs one more: one chip and one diary row with ×2', async ({ signedIn: page }) => {
  const sheet = await addHummus(page)
  const chip = sheet.getByRole('button', { name: `${t('foodDetails')}: ${HUMMUS.name}` })
  await chip.click()
  await page
    .getByRole('dialog', { name: t('foodDetails') })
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
  // The ×2 sits right after the food's name, not out by the kcal.
  const name = (await row.locator('.entry-name').boundingBox())!
  const badge = (await row.locator('.added-count').boundingBox())!
  const gap = Math.max(name.x - (badge.x + badge.width), badge.x - (name.x + name.width))
  expect(gap).toBeLessThanOrEqual(10)
})

test("a lit history row keeps its pencil's circle, and its trash ripples as the row goes", async ({
  signedIn: page,
}) => {
  const sheet = await addHummus(page)
  const row = sheet.locator('.saved-row').filter({ has: page.getByRole('button', { name: t('removeFromHistory') }) })
  await row.locator('.entry-name').hover()
  // Lit, and the circle a different shade from the lit row.
  const shades = () =>
    row.evaluate((el) => {
      const lit = getComputedStyle(el).backgroundColor
      return [lit !== 'rgba(0, 0, 0, 0)', lit !== getComputedStyle(el.querySelector('.circle')!).backgroundColor]
    })
  await expect.poll(shades).toEqual([true, true])

  // The ripple is drawn inside the button; when the press removes the row, it finishes where the button was.
  await expect(page.locator('.ripple-layer')).toHaveCount(0) // earlier presses' ripples have run out
  await row.getByRole('button', { name: t('removeFromHistory') }).click()
  await expect(page.locator('.ripple-layer')).toBeAttached()
  await expect(row).toHaveCount(0)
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

/** Ripples play 20× slower, so a check still finds one on a slow runner. */
async function slowRipples(page: Page) {
  await page.evaluate(() => {
    // oxlint-disable-next-line typescript/unbound-method -- called below with the element as `this`
    const animate = Element.prototype.animate
    Element.prototype.animate = function (this: Element, ...args) {
      const run = animate.apply(this, args)
      run.playbackRate = 0.05
      return run
    }
  })
}

test('a meal opens Add food over its own ripple, not under it', async ({ signedIn: page }) => {
  await slowRipples(page)
  await page.getByRole('button', { name: t('addToMeal', { meal: t('breakfast') }) }).click()
  const sheet = page.getByRole('dialog', { name: t('addFood') })
  await expect(sheet).toBeVisible()
  const layer = page.locator('.ripple-layer')
  await expect(layer).toBeAttached()
  // The layer each is drawn in: the highest z-index among it and its ancestors.
  const level = (el: Element) => {
    let z = 0
    for (let n: Element | null = el; n; n = n.parentElement) z = Math.max(z, Number(getComputedStyle(n).zIndex) || 0)
    return z
  }
  const ripple = await layer.first().evaluate(level)
  const backdrop = await sheet.evaluate(level)
  expect(ripple).toBeLessThan(backdrop)
})

test("a ripple stays under the control's content and moves with it", async ({ signedIn: page }) => {
  await slowRipples(page)
  const head = page.getByRole('button', { name: t('addToMeal', { meal: t('breakfast') }) })
  const box = (await head.boundingBox())!
  const at = {
    pointerId: 1,
    pointerType: 'mouse',
    isPrimary: true,
    button: 0,
    buttons: 1,
    width: 1,
    height: 1,
    pressure: 0.5,
  }
  // Held: the ripple plays, Add food does not open yet. Again if the diary redrew the row meanwhile.
  await expect(async () => {
    await head.dispatchEvent('pointercancel', at)
    await head.dispatchEvent('pointerdown', { ...at, clientX: box.x + 20, clientY: box.y + box.height / 2 })
    await page.evaluate(() => scrollBy(0, 60))
    const seen = await head.evaluate((el) => {
      const layer = el.querySelector('.ripple-layer')
      if (!layer) return 'no ripple'
      const [a, b] = [layer.getBoundingClientRect(), el.getBoundingClientRect()]
      return [
        // Under the control's content (its plus circle, its text): the control is its own layer, the ripple below it.
        getComputedStyle(el).isolation,
        getComputedStyle(layer).zIndex,
        // Scrolled with its control (#9).
        a.top === b.top && a.left === b.left && a.width === b.width && a.height === b.height,
      ]
    })
    expect(seen).toEqual(['isolate', '-1', true])
  }).toPass()
})

test('an amount typed before the food starts the amount page on it, in grams', async ({ signedIn: page }) => {
  const sheet = await openAddFood(page)
  await sheet.getByRole('searchbox').fill('30 גרם חומוס')
  const row = sheet.getByRole('button', { name: new RegExp(`^${HUMMUS.name}`) }).first()
  await expect(row.locator('.applied-amount')).toContainText('30')
  await expect(row.locator('.applied-amount')).toContainText('75')
  await sheet.getByRole('searchbox').fill('2 כפות חומוס')
  await expect(row.locator('.applied-amount')).toContainText('75')
  await sheet
    .getByRole('button', { name: new RegExp(`^${HUMMUS.name}`) })
    .first()
    .click()
  await expect(sheet.getByRole('textbox', { name: t('grams') })).toHaveValue('30')
  await sheet.getByRole('button', { name: t('add'), exact: true }).click()
  await expect(sheet.getByRole('button', { name: `${t('foodDetails')}: ${HUMMUS.name}` })).toContainText('75')
})

test('a food logged in slices is counted in slices, on the amount typed in search', async ({
  signedIn: page,
}, info) => {
  const sheet = await openAddFood(page)
  await sheet.getByRole('tab', { name: t('tabManual') }).click()
  await sheet.getByRole('textbox', { name: t('name') }).fill('חלה פשוטה')
  await sheet.getByRole('textbox', { name: t('amount') }).fill('3 פרוסות')
  await sheet.getByRole('textbox', { name: t('calories') }).fill('240')
  await sheet.getByRole('button', { name: t('save') }).click()
  await sheet.getByRole('tab', { name: t('tabSearch') }).click()

  // "חלה 2 פרוסות" (any order) finds the food once, and a tap opens its amount page on 2 slices, to confirm.
  await sheet.getByRole('searchbox').fill('חלה 2 פרוסות')
  await expect(sheet.getByRole('button', { name: /^חלה פשוטה/ })).toHaveCount(1)
  await sheet.getByRole('button', { name: /^חלה פשוטה/ }).click()
  await expect(sheet.getByRole('textbox', { name: 'פרוסות' })).toHaveValue('2')
  await expect(sheet.getByText('160', { exact: true })).toBeVisible()
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${info.project.name}-slices.png` })
  await sheet.getByRole('button', { name: t('add'), exact: true }).click()
  await expect(sheet.getByRole('button', { name: `${t('foodDetails')}: חלה פשוטה` }).first()).toBeVisible()
})

test('a bare count of a countable food ("5 קשיו") opens on 5 pieces, or offers the AI when one has no weight', async ({
  signedIn: page,
}, info) => {
  // Tzameret weighs one cashew at 1.5 g; the berries list no unit.
  await page.route('https://data.gov.il/**', (route) => {
    const url = decodeURIComponent(route.request().url())
    const cashew = url.includes('8847')
    if (url.includes('755d28c0'))
      return route.fulfill({ json: { result: { records: cashew ? [{ mida: '100', mishkal: '1.5' }] : [] } } })
    const rows = url.includes('קשיו')
      ? [{ Code: '8847', shmmitzrach: 'אגוזי קשיו, קלויים', food_energy: '580', protein: '15', total_fat: '47' }]
      : [{ Code: '9100', shmmitzrach: 'פירות יער', food_energy: '50', carbohydrates: '12' }]
    return route.fulfill({ json: { result: { records: rows } } })
  })
  const sheet = await openAddFood(page)
  await sheet.getByRole('searchbox').fill('5 קשיו')
  await sheet.getByRole('button', { name: /^אגוזי קשיו/ }).click()
  await expect(sheet.getByRole('textbox', { name: t('grams') })).toHaveValue('7.5')
  await expect(sheet.getByText('44', { exact: true })).toBeVisible()
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${info.project.name}-cashew.png` })
  await sheet.getByRole('button', { name: t('add'), exact: true }).click()
  await expect(sheet.getByRole('button', { name: `${t('foodDetails')}: אגוזי קשיו, קלויים` })).toBeVisible()

  await sheet.getByRole('searchbox').fill('3 פירות יער')
  await sheet.getByRole('button', { name: /^פירות יער/ }).click()
  await expect(sheet.getByRole('textbox', { name: t('grams') })).toHaveValue('')
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${info.project.name}-unknown.png` })
  await sheet.getByRole('button', { name: t('pieceEstimate') }).click()
  await expect(sheet.getByRole('textbox', { name: t('aiLabel') })).toHaveValue('3 פירות יער')
})
