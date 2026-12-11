import { useMemo, useState } from 'react'
import { useStore } from '../../store'
import { matchesFood } from '../../lib/foods'
import { foodHistory, historyKey, type HiddenHistory, type HistoryFood } from '../../lib/history'
import type { Meal } from '../../types'

const MAX_HISTORY = 20

/** The history, best guesses for this meal first; the search narrows it. */
export function useHistory(q: string, meal: Meal) {
  const entries = useStore((s) => s.entries)
  const [hidden, setHidden] = useState<HiddenHistory>(readHidden)
  const all = useMemo(() => foodHistory(entries, meal, hidden), [entries, meal, hidden])
  const rows = all.filter((e) => matchesFood(e.name, q)).slice(0, MAX_HISTORY)
  /** Hides a row (on this device), or brings it back with `at` 0. */
  const hide = (e: HistoryFood, at = Date.now()) => {
    const next = { ...hidden, [historyKey(e)]: at }
    localStorage.setItem(HIDDEN_KEY, JSON.stringify(next))
    setHidden(next)
  }
  return { rows, hide }
}

const HIDDEN_KEY = 'kal.hiddenHistory'

function readHidden(): HiddenHistory {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? '{}')
    if (!v || typeof v !== 'object') return {}
    return Object.fromEntries(Object.entries(v).filter((kv): kv is [string, number] => typeof kv[1] === 'number'))
  } catch {
    return {}
  }
}
