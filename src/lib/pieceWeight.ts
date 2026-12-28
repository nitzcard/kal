/**
 * The typical weight of one piece of a food eaten by count ("5 קשיו", "10 olives"), for when the food lists no unit
 * of its own. Matched by a word in the food's name, Hebrew or English; spreads, oils, milks and flours made of it are
 * not pieces, nor are cakes, salads and soup almonds.
 */

/** [Hebrew word stems, English word stems, grams of one]. The first match wins, so the more specific come first. */
const PIECES: [he: string[], en: string[], grams: number][] = [
  [['עגבניות שרי', 'עגבניית שרי', 'שרי'], ['cherry tomato'], 15],
  [['תמר מג׳הול', "תמר מג'הול", 'מג׳הול', "מג'הול"], ['medjool'], 24],
  [['קשיו'], ['cashew'], 1.5],
  [['שקד'], ['almond'], 1.2],
  [['פקאן'], ['pecan'], 2],
  [['אגוז ברזיל', 'אגוזי ברזיל'], ['brazil nut'], 5],
  [['לוז', 'אילסר'], ['hazelnut', 'filbert'], 1.4],
  [['מקדמיה'], ['macadamia'], 2.5],
  [['אגוז מלך', 'אגוזי מלך'], ['walnut'], 4],
  [['פיסטוק'], ['pistachio'], 0.7],
  [['בוטן', 'בוטנים'], ['peanut'], 0.7],
  [['זית', 'זיתים'], ['olive'], 4],
  [['ענב', 'ענבים'], ['grape'], 5],
  [['צימוק', 'צימוקים'], ['raisin'], 0.5],
  [['אוכמני'], ['blueberr'], 1.5],
  [['פטל'], ['raspberr'], 2],
  [['תות'], ['strawberr'], 12],
  [['דובדבן', 'דובדבנים'], ['cherr'], 8],
  [['משמש מיובש', 'משמשים מיובשים', 'מישמש מיובש'], ['dried apricot'], 8],
  [['שזיף מיובש', 'שזיפים מיובשים'], ['prune'], 9],
  [['תאנה מיובשת', 'תאנים מיובשות'], ['dried fig'], 8],
  [['תמר', 'תמרים'], ['date'], 8],
  [['ליצ׳י', "ליצ'י"], ['lychee', 'litchi'], 10],
  [['קומקוואט'], ['kumquat'], 19],
  [['אדממה'], ['edamame'], 0.6],
]

/** Made of the food, not pieces of it: "שמן זית", "חמאת בוטנים", "almond milk". */
const NOT_PIECES =
  /(?:^|[\s,])(?:שמן|חמאת|ממרח|חלב|משקה|קמח|מיץ|רסק|ריבת|ריבה|טחינת|oil|butter|spread|milk|drink|flour|juice|paste|jam|עוגת|עוגה|עוגיות|עוגיית|לחם|יוגורט|גלידת|גלידה|סלט|מרק|חטיף|cake|cookies?|bread|yogh?urt|ice cream|salad|soup|bar)(?:$|[\s,])/iu

/** The words of a name, without punctuation. */
const words = (name: string) =>
  name
    .toLowerCase()
    .split(/[\s,()\-–/]+/u)
    .filter(Boolean)

/** Words that only start like a stem: "grapefruit" is no grape, "שרימפס" no cherry tomato. */
const LOOKALIKE = /^[הוש]?(?:grapefruit|שרימפ)/iu

/** Whether the stem starts a word of the name (or a run of its words), so "שקד" finds "שקדים" and "והשקדים"'s stem after one prefix letter (ה, ו, ש). */
function hasStem(name: string, stem: string) {
  const w = words(name).filter((word) => !LOOKALIKE.test(word))
  const s = stem.toLowerCase().split(/\s+/u)
  return w.some((_, i) =>
    s.every((part, j) => {
      const word = w[i + j] ?? ''
      return word.startsWith(part) || (/^[הוש]/u.test(word) && word.slice(1).startsWith(part))
    }),
  )
}

/** Grams of one piece of the food, or null when it isn't one eaten by count that we know. */
export function typicalPiece(name: string): number | null {
  if (NOT_PIECES.test(name)) return null
  // A medium apple. Avoid stem matches like applesauce and תפוח אדמה.
  if (/^(?:apples?|תפוח(?:ים)?)(?:,? (?:raw|fresh|medium|עץ|טרי|טריים))?$/iu.test(name.trim())) return 182
  for (const [he, en, grams] of PIECES) if ([...he, ...en].some((s) => hasStem(name, s))) return grams
  return null
}
