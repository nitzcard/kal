import { describe, expect, it } from 'vite-plus/test'
import { typicalPiece } from './pieceWeight'

describe('typicalPiece', () => {
  it.each([
    ['קשיו', 1.5],
    ['אגוזי קשיו, טבעיים', 1.5],
    ['Nuts, cashew, roasted', 1.5],
    ['שקדים', 1.2],
    ['Almonds', 1.2],
    ['זיתים ירוקים', 4],
    ['Olives, black', 4],
    ['ענבים', 5],
    ['עגבניות שרי', 15],
    ['תמר מג׳הול', 24],
    ['תמרים', 8],
  ])('%s weighs %s g', (name, grams) => {
    expect(typicalPiece(name)).toBe(grams)
  })

  it.each([
    'שמן זית',
    'חמאת בוטנים',
    'Almond milk',
    'Olive oil',
    'אורז',
    'משקה שקדים',
    'Grapefruit',
    'שרימפס',
    'שקדי מרק',
    'סלט זיתים',
  ])('%s is not counted', (name) => {
    expect(typicalPiece(name)).toBeNull()
  })
})
