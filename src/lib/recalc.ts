import { round1 } from './macros'
import type { EstimatedItem, FoodEntry, Macros } from '../types'

/** One line sent to the AI: a food and portion, and every diary entry that has exactly that food and portion. */
export interface RecalcLine {
  text: string
  entries: FoodEntry[]
}

/** The foods to re-check, in diary order: the same name and amount twice is asked about once. */
export function recalcLines(entries: readonly FoodEntry[]): RecalcLine[] {
  const lines = new Map<string, RecalcLine>()
  for (const e of entries.toSorted((a, b) => a.createdAt - b.createdAt)) {
    const name = e.name.trim()
    const amount = e.amount?.trim()
    const text = amount ? `${name} — ${amount}` : name
    const line = lines.get(text)
    if (line) line.entries.push(e)
    else lines.set(text, { text, entries: [e] })
  }
  return [...lines.values()]
}

/** The new values for each entry; only the macros change, the name and amount stay as logged. */
export function recalcPatches(lines: readonly RecalcLine[], items: readonly EstimatedItem[]) {
  return lines.flatMap((line, i) => {
    const it = items[i]
    if (!it) return []
    const macros: Required<Macros> = {
      kcal: it.kcal,
      protein: it.protein,
      carbs: it.carbs,
      fat: it.fat,
      fiber: it.fiber ?? 0,
    }
    return line.entries.map((entry) => ({ entry, macros }))
  })
}

/**
 * The foods as plain text to paste into any AI chat: a request on the first line, then each meal's foods with the
 * portion and the values logged now, so the other AI can check them.
 */
export function recalcText(intro: string, groups: readonly { title: string; entries: readonly FoodEntry[] }[]) {
  const parts = [intro]
  for (const g of groups) {
    const lines = recalcLines(g.entries)
    if (!lines.length) continue
    parts.push('', g.title)
    for (const l of lines) {
      const [e] = l.entries
      if (!e) continue
      const count = l.entries.length > 1 ? ` ×${l.entries.length}` : ''
      const values = `${Math.round(e.kcal)} kcal, protein ${round1(e.protein)} g, carbs ${round1(e.carbs)} g, fat ${round1(e.fat)} g, fiber ${round1(e.fiber ?? 0)} g`
      parts.push(`- ${l.text}${count} [${values}]`)
    }
  }
  return parts.join('\n')
}
