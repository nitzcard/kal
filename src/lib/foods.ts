/**
 * Small built-in database of common foods, values per 100 g. Israeli foods follow the Ministry of
 * Health's Tzameret database (schnitzel = code 818, home fried chicken breast; pita 1955; challah 1958;
 * hummus 1640; tahini 1887 / 1898; falafel 1650; labneh 8689); the rest are USDA figures.
 * [english, hebrew, kcal, protein, carbs, fat, typical serving in grams, fiber]
 */
type Row = [string, string, number, number, number, number, number, number]

const ROWS: Row[] = [
  ['Egg, whole (large)', 'ביצה', 143, 12.6, 0.7, 9.5, 55, 0],
  ['Egg white', 'חלבון ביצה', 52, 10.9, 0.7, 0.2, 33, 0],
  ['Chicken breast, cooked', 'חזה עוף מבושל', 165, 31, 0, 3.6, 150, 0],
  ['Chicken thigh, cooked', 'פרגית צלויה', 209, 26, 0, 10.9, 150, 0],
  ['Schnitzel, fried', 'שניצל מטוגן', 270, 25.7, 18.3, 9.3, 150, 1.2],
  ['Beef, lean ground, cooked', 'בשר בקר טחון רזה מבושל', 250, 26, 0, 15, 120, 0],
  ['Steak, sirloin, cooked', 'סטייק סינטה', 271, 25, 0, 19, 200, 0],
  ['Salmon, cooked', 'סלמון', 206, 22, 0, 12.4, 150, 0],
  ['Tuna in water, drained', 'טונה במים', 116, 25.5, 0, 0.8, 80, 0],
  ['Tofu, firm', 'טופו', 144, 15.8, 2.8, 8.7, 100, 2.3],
  ['White rice, cooked', 'אורז לבן מבושל', 130, 2.7, 28, 0.3, 180, 0.4],
  ['Brown rice, cooked', 'אורז מלא מבושל', 123, 2.7, 25.6, 1, 180, 1.6],
  ['Pasta, cooked', 'פסטה מבושלת', 158, 5.8, 31, 0.9, 200, 1.8],
  ['Couscous, cooked', 'קוסקוס מבושל', 112, 3.8, 23, 0.2, 150, 1.4],
  ['Bulgur, cooked', 'בורגול מבושל', 83, 3.1, 18.6, 0.2, 150, 4.5],
  ['Quinoa, cooked', 'קינואה מבושלת', 120, 4.4, 21.3, 1.9, 150, 2.8],
  ['Oats, dry', 'שיבולת שועל', 379, 13.2, 67.7, 6.5, 40, 10.6],
  ['Potato, boiled', 'תפוח אדמה מבושל', 87, 1.9, 20, 0.1, 150, 1.8],
  ['Sweet potato, baked', 'בטטה אפויה', 90, 2, 20.7, 0.2, 150, 3.3],
  ['French fries', 'צ׳יפס', 312, 3.4, 41, 15, 120, 3.8],
  ['Pita bread', 'פיתה', 242, 8.5, 50.2, 0.8, 100, 1.9],
  ['White bread', 'לחם לבן', 265, 9, 49, 3.2, 30, 2.7],
  ['Whole-wheat bread', 'לחם מלא', 247, 13, 41, 3.4, 30, 6],
  ['Challah', 'חלה', 253, 8, 50, 2.1, 50, 3.3],
  ['Hummus', 'חומוס (ממרח)', 269, 10.8, 12, 17.6, 60, 7.1],
  ['Tahini (prepared)', 'טחינה מוכנה', 272, 7.1, 10.5, 23.2, 30, 5.7],
  ['Tahini paste, raw', 'טחינה גולמית', 665, 24, 2, 60, 15, 11],
  ['Falafel ball', 'פלאפל', 269, 7.7, 24.8, 13.3, 16, 5.9],
  ['Shakshuka', 'שקשוקה', 110, 6, 6, 7, 250, 1.5],
  ['Israeli salad', 'סלט ישראלי', 45, 1, 5, 2.5, 150, 1.5],
  ['Cottage cheese 5%', 'קוטג׳ 5%', 98, 11, 3, 5, 250, 0],
  ['White cheese 5%', 'גבינה לבנה 5%', 90, 9, 4, 5, 250, 0],
  ['Labneh 5%', 'לבנה 5%', 93, 8, 4, 5, 40, 0],
  ['Yellow cheese 28%', 'גבינה צהובה 28%', 350, 25, 0.5, 28, 25, 0],
  ['Feta / Bulgarian cheese', 'גבינה בולגרית', 250, 15, 2, 20, 30, 0],
  ['Greek yogurt 0%', 'יוגורט יווני 0%', 59, 10.3, 3.6, 0.4, 170, 0],
  ['Yogurt 3%', 'יוגורט 3%', 61, 3.5, 4.7, 3.3, 200, 0],
  ['Milk 3%', 'חלב 3%', 60, 3.2, 4.7, 3, 240, 0],
  ['Milk 1%', 'חלב 1%', 42, 3.4, 5, 1, 240, 0],
  ['Whey protein powder', 'אבקת חלבון', 400, 80, 8, 6, 30, 0],
  ['Butter', 'חמאה', 717, 0.9, 0.1, 81, 10, 0],
  ['Olive oil', 'שמן זית', 884, 0, 0, 100, 14, 0],
  ['Peanut butter', 'חמאת בוטנים', 588, 25, 20, 50, 16, 6],
  ['Almonds', 'שקדים', 579, 21, 22, 50, 28, 12.5],
  ['Walnuts', 'אגוזי מלך', 654, 15, 14, 65, 28, 6.7],
  ['Avocado', 'אבוקדו', 160, 2, 8.5, 14.7, 100, 6.7],
  ['Banana', 'בננה', 89, 1.1, 22.8, 0.3, 120, 2.6],
  ['Apple', 'תפוח', 52, 0.3, 13.8, 0.2, 180, 2.4],
  ['Orange', 'תפוז', 47, 0.9, 11.8, 0.1, 150, 2.4],
  ['Dates, Medjool', 'תמר מג׳הול', 277, 1.8, 75, 0.2, 24, 6.7],
  ['Grapes', 'ענבים', 69, 0.7, 18, 0.2, 150, 0.9],
  ['Watermelon', 'אבטיח', 30, 0.6, 7.6, 0.2, 300, 0.4],
  ['Cucumber', 'מלפפון', 15, 0.7, 3.6, 0.1, 100, 0.5],
  ['Tomato', 'עגבנייה', 18, 0.9, 3.9, 0.2, 120, 1.2],
  ['Broccoli, cooked', 'ברוקולי מבושל', 35, 2.4, 7.2, 0.4, 150, 3.3],
  ['Lentils, cooked', 'עדשים מבושלות', 116, 9, 20, 0.4, 150, 7.9],
  ['Chickpeas, cooked', 'גרגרי חומוס מבושלים', 164, 8.9, 27.4, 2.6, 150, 7.6],
  ['Bamba', 'במבה', 535, 15, 39, 35, 25, 3],
  ['Bourekas, cheese', 'בורקס גבינה', 360, 9, 30, 23, 100, 1.5],
  ['Pizza, cheese', 'פיצה', 266, 11, 33, 10, 110, 2.3],
  ['Hamburger patty, beef', 'קציצת המבורגר', 254, 17, 0, 20, 150, 0],
  ['Sabich (pita)', 'סביח', 230, 7, 22, 13, 350, 3],
  ['Shawarma (pita)', 'שווארמה בפיתה', 220, 13, 18, 11, 400, 1.5],
  ['Dark chocolate 70%', 'שוקולד מריר 70%', 598, 7.8, 46, 43, 100, 10.9],
  ['Milk chocolate', 'שוקולד חלב', 535, 7.7, 59, 30, 100, 3.4],
  ['Granola', 'גרנולה', 471, 10, 64, 20, 50, 6.5],
  ['Honey', 'דבש', 304, 0.3, 82, 0, 21, 0],
  ['Sugar', 'סוכר', 387, 0, 100, 0, 5, 0],
  ['Coffee with milk (cup)', 'קפה הפוך', 40, 2.2, 3.4, 2, 240, 0],
  ['Orange juice', 'מיץ תפוזים', 45, 0.7, 10.4, 0.2, 250, 0.2],
  ['Cola', 'קולה', 42, 0, 10.6, 0, 330, 0],
  ['Beer', 'בירה', 43, 0.5, 3.6, 0, 330, 0],
  ['Wine, red', 'יין אדום', 85, 0.1, 2.6, 0, 150, 0],
]

interface DbFood {
  id: string
  en: string
  he: string
  kcal: number
  protein: number
  carbs: number
  fat: number
  fiber: number
  serving: number
  /** Set for foods eaten by count; one weighs `serving` grams. */
  unit?: [en: string, he: string]
  /** Tzameret food code, to offer its sizes (small / medium / large) beside the one unit. */
  tzCode?: string
}

/** Built-in foods that are eaten by count; one of them weighs the typical serving: english name → [unit, Hebrew unit]. */
const COUNTED: Record<string, [string, string]> = {
  'Egg, whole (large)': ['egg', 'ביצה'],
  'Egg white': ['egg white', 'חלבון'],
  'Pita bread': ['pita', 'פיתה'],
  'White bread': ['slice', 'פרוסה'],
  'Whole-wheat bread': ['slice', 'פרוסה'],
  'Yellow cheese 28%': ['slice', 'פרוסה'],
  'Olive oil': ['tablespoon', 'כף'],
  'Peanut butter': ['tablespoon', 'כף'],
  'Tahini paste, raw': ['tablespoon', 'כף'],
  Honey: ['tablespoon', 'כף'],
  Sugar: ['teaspoon', 'כפית'],
  'Falafel ball': ['ball', 'כדור'],
  'Dates, Medjool': ['date', 'תמר'],
  Banana: ['banana', 'בננה'],
  Apple: ['apple', 'תפוח'],
  Orange: ['orange', 'תפוז'],
  Cucumber: ['cucumber', 'מלפפון'],
  Tomato: ['tomato', 'עגבנייה'],
}

/** Built-in foods whose government-database entry lists sizes: english name → Tzameret code. */
const TZ_CODES: Record<string, string> = {
  Apple: '3201',
  Banana: '3225',
  Orange: '3120',
  Tomato: '3663',
  Cucumber: '3793',
  'Egg, whole (large)': '1561',
}

export const FOODS: DbFood[] = ROWS.map(([en, he, kcal, protein, carbs, fat, serving, fiber], i) => ({
  id: `db${i}`,
  en,
  he,
  kcal,
  protein,
  carbs,
  fat,
  fiber,
  serving,
  unit: COUNTED[en],
  tzCode: TZ_CODES[en],
}))

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/["'׳״]/g, '')
    .trim()

/** Whether every word of the search appears in the name; an empty search matches everything. */
export function matchesFood(name: string, q: string) {
  const hay = norm(name)
  return norm(q)
    .split(/\s+/)
    .every((w) => hay.includes(w))
}

export function searchFoods(q: string, limit = 12) {
  const n = norm(q)
  if (!n) return []
  const words = n.split(/\s+/)
  return FOODS.map((f) => {
    const hay = `${norm(f.en)} ${norm(f.he)}`
    if (!words.every((w) => hay.includes(w))) return null
    const starts = norm(f.en).startsWith(n) || norm(f.he).startsWith(n)
    return { f, score: starts ? 0 : 1 }
  })
    .filter((x): x is { f: DbFood; score: number } => x !== null)
    .toSorted((a, b) => a.score - b.score)
    .slice(0, limit)
    .map((x) => x.f)
}

/** The built-in food with this name (either language), e.g. to find the sizes of a food from the history. */
export const builtIn = (name: string) => {
  const key = norm(name)
  return FOODS.find((f) => norm(f.en) === key || norm(f.he) === key)
}
