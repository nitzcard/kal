import { randomBytes, randomInt } from 'node:crypto'
import { test as base, expect, type Page } from '@playwright/test'
import { translate, type DictKey } from '../src/lib/i18n'

/** An app label, in Hebrew (the app's default language). */
export const t = (key: DictKey, params?: Record<string, string | number>) => translate('he', key, params)

/** A Tzameret (Ministry of Health) food the mocked search finds, per 100 g. */
export const HUMMUS = { name: 'חומוס מוכן', kcal: 250, protein: 8, carbs: 14, fat: 17, fiber: 6 }
/** What the mocked AI answers to any description. */
export const EGGS = { name: 'ביצים מקושקשות', amount: '2 ביצים', grams: 120, kcal: 180 }
/** What the mocked AI answers in the Ask AI chat. */
export const ANSWER = 'היום אכלת מעט חלבון.'

/** Outside services are mocked: tests never reach the internet and always get the same answers. */
async function mockOutside(page: Page) {
  await page.route(
    (url) => url.hostname !== 'localhost',
    (route) => route.abort(),
  )
  await page.route('https://data.gov.il/**', (route) => {
    const servings = route.request().url().includes('755d28c0')
    const food = {
      Code: '9001',
      shmmitzrach: HUMMUS.name,
      english_name: 'Hummus, ready',
      food_energy: String(HUMMUS.kcal),
      protein: String(HUMMUS.protein),
      carbohydrates: String(HUMMUS.carbs),
      total_fat: String(HUMMUS.fat),
      total_dietary_fiber: String(HUMMUS.fiber),
    }
    return route.fulfill({ json: { result: { records: servings ? [] : [food] } } })
  })
  await page.route('https://*.openfoodfacts.org/**', (route) => route.fulfill({ json: { hits: [] } }))
  await page.route('**/api/ai', (route) => {
    const body = route.request().postData() ?? ''
    // The food estimate asks for JSON; the chat asks a question.
    const content =
      body.includes('food_items') || body.includes('json_object')
        ? JSON.stringify({
            items: [
              {
                name: EGGS.name,
                amount: EGGS.amount,
                grams: EGGS.grams,
                kcal: EGGS.kcal,
                protein_g: 12,
                carbs_g: 1,
                fat_g: 13,
                fiber_g: 0,
              },
            ],
          })
        : ANSWER
    return route.fulfill({ json: { choices: [{ message: { content } }] } })
  })
}

/** Each test signs up from its own address: the server allows only a few new accounts per address. */
const randomIp = () => `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`

export const newUser = () => ({ username: `e2e${randomBytes(5).toString('hex')}`, password: 'e2e-password' })

export const test = base.extend<{ signedIn: Page; welcomed: boolean }>({
  /** Whether this browser has already closed the first-visit welcome (src/components/Welcome.tsx). */
  welcomed: [true, { option: true }],
  page: async ({ page, welcomed }, provide) => {
    if (welcomed) await page.addInitScript(() => localStorage.setItem('kal-welcomed', '1'))
    await page.setExtraHTTPHeaders({ 'CF-Connecting-IP': randomIp() })
    await mockOutside(page)
    await provide(page)
  },
  /** A page signed in to a brand-new, empty account, on the diary. */
  signedIn: async ({ page }, provide) => {
    const res = await page.request.post('/api/register', {
      data: newUser(),
      headers: { 'CF-Connecting-IP': randomIp() },
    })
    expect(res.status()).toBe(201)
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1, name: t('navDiary') })).toBeVisible()
    await provide(page)
  },
})

export { expect }

/** Opens Add food from the round + button. */
export async function openAddFood(page: Page) {
  await page.getByRole('button', { name: t('addFood'), exact: true }).click()
  const sheet = page.getByRole('dialog', { name: t('addFood') })
  await expect(sheet).toBeVisible()
  return sheet
}

/** Searches the food databases and adds 100 g of the mocked hummus. */
export async function addHummus(page: Page) {
  const sheet = await openAddFood(page)
  await sheet.getByRole('searchbox').fill('חומוס')
  await sheet.getByRole('button', { name: new RegExp(`^${HUMMUS.name}`) }).click()
  // A search result opens the amount step first; Add logs it.
  await sheet.getByRole('button', { name: t('add'), exact: true }).click()
  await expect(sheet.getByRole('button', { name: t('foodDetails') + ': ' + HUMMUS.name })).toBeVisible()
  return sheet
}
