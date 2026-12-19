// Presentation screenshots (phone, Hebrew) on a demo account: six weeks of meals and weigh-ins, so the trend weight,
// measured TDEE and Progress charts have something to show. Not part of `npm run e2e`:
//   SCREENSHOTS=1 npx playwright test e2e/screenshots.spec.ts --project=iphone-17
// →  docs/screenshots/NN-name.png
import type { FoodEntry, Meal, WeightEntry } from '../src/types'
import { expect, newUser, t, test } from './fixtures'

test.skip(!process.env.SCREENSHOTS, 'run with SCREENSHOTS=1')

const DAYS = 42

type Food = [name: string, amount: string, kcal: number, protein: number, carbs: number, fat: number, fiber: number]
const MENU: Record<Meal, Food[][]> = {
  breakfast: [
    [
      ['יוגורט חלבון', '200 גרם', 130, 20, 8, 0, 0],
      ['שיבולת שועל', '40 גרם', 150, 5, 26, 3, 4],
    ],
    [
      ['ביצים מקושקשות', '2 ביצים', 180, 12, 1, 13, 0],
      ['לחם מחמצת', '2 פרוסות', 160, 6, 30, 1, 3],
      ['סלט ירקות', 'קערה', 60, 2, 9, 2, 3],
    ],
    [
      ["קוטג' 5%", '125 גרם', 120, 14, 4, 6, 0],
      ['פיתה מלאה', '1', 170, 7, 32, 2, 5],
    ],
  ],
  lunch: [
    [
      ['חזה עוף בגריל', '150 גרם', 250, 46, 0, 6, 0],
      ['אורז', '150 גרם', 195, 4, 42, 1, 1],
      ['סלט ישראלי', 'קערה', 90, 2, 10, 5, 3],
    ],
    [
      ['שקשוקה', 'מחבת קטנה', 320, 18, 16, 20, 4],
      ['חלה', 'פרוסה', 130, 4, 24, 2, 1],
    ],
    [
      ['חומוס מוכן', '150 גרם', 375, 12, 21, 26, 9],
      ['פיתה', '1', 200, 7, 40, 1, 2],
      ['פלאפל', '4 כדורים', 230, 8, 22, 12, 5],
    ],
  ],
  dinner: [
    [
      ['סלמון אפוי', '150 גרם', 310, 32, 0, 20, 0],
      ['בטטה אפויה', '200 גרם', 180, 4, 41, 0, 6],
    ],
    [
      ['פסטה ברוטב עגבניות', 'צלחת', 420, 14, 72, 8, 5],
      ['גבינה בולגרית', '30 גרם', 80, 5, 1, 6, 0],
    ],
    [
      ['קציצות בקר', '4', 380, 28, 10, 25, 1],
      ['פתיתים', '150 גרם', 230, 7, 45, 2, 2],
    ],
  ],
  snack: [
    [
      ['תפוח', '1 בינוני', 95, 0, 25, 0, 4],
      ['שקדים', '25 גרם', 145, 5, 5, 12, 3],
    ],
    [['חטיף חלבון', '1', 200, 20, 20, 7, 3]],
    [
      ['בננה', '1', 105, 1, 27, 0, 3],
      ['במבה', 'שקית קטנה', 135, 4, 10, 9, 1],
    ],
  ],
}

const dateKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

function demoDiary() {
  const entries: FoodEntry[] = []
  const weights: WeightEntry[] = []
  const today = new Date()
  for (let i = DAYS - 1; i >= 0; i--) {
    const day = new Date(today)
    day.setDate(today.getDate() - i)
    const date = dateKey(day)
    ;(['breakfast', 'lunch', 'dinner', 'snack'] as Meal[]).forEach((meal, m) => {
      for (const [name, amount, kcal, protein, carbs, fat, fiber] of MENU[meal][(i + m) % 3] ?? [])
        entries.push({
          id: `${date}-${meal}-${name}`,
          date,
          meal,
          name,
          amount,
          source: 'db',
          createdAt: day.getTime() + m * 3_600_000,
          kcal,
          protein,
          carbs,
          fat,
          fiber,
        })
    })
    // weighed most mornings: about 0.45 kg a week down, with day-to-day water noise
    if (i % 7 !== 3)
      weights.push({ date, kg: Math.round((86.4 - (DAYS - i) * 0.065 + Math.sin(i * 1.7) * 0.4) * 10) / 10 })
  }
  return { entries, weights }
}

test('presentation screenshots on a demo diary', async ({ page }) => {
  test.setTimeout(120_000)
  const res = await page.request.post('/api/register', { data: newUser() })
  expect(res.status()).toBe(201)
  const imported = await page.request.post('/api/import', {
    data: {
      ...demoDiary(),
      profile: {
        sex: 'male',
        birthYear: 1991,
        heightCm: 178,
        activity: 'light',
        goal: 'lose',
        rate: 0.5,
        targetWeightKg: 80,
        tdeeMode: 'measured',
      },
      mode: 'replace',
    },
  })
  expect(imported.status()).toBe(204)
  // no install banner, and no floating theme / feedback buttons over the content
  await page.addInitScript(() => localStorage.setItem('kal-install-dismissed', '1'))
  const shot = (name: string) =>
    page.screenshot({ path: `docs/screenshots/${name}.png`, style: '.quick-btn { display: none !important }' })

  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1, name: t('navDiary') })).toBeVisible()
  await page.waitForTimeout(1500)
  await shot('01-diary')

  // Add food: history first, then the Ministry of Health's database as you type
  await page.getByRole('button', { name: t('addFood'), exact: true }).click()
  const sheet = page.getByRole('dialog', { name: t('addFood') })
  await expect(sheet).toBeVisible()
  await sheet.getByRole('searchbox').fill('חומוס')
  await page.waitForTimeout(2500)
  await shot('02-add-food')
  await page.keyboard.press('Escape')

  // Weight lives on Progress now: the trend, its changes and the chart
  await page.goto('/stats')
  await page.waitForTimeout(1500)
  await page.locator('.weight-card').evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await page.waitForTimeout(800)
  await shot('03-weight')

  await page.goto('/stats')
  await page.waitForTimeout(2000)
  await shot('04-progress')
})
