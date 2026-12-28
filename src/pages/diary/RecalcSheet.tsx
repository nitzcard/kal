import { useMemo, useRef, useState } from 'react'
import { useStore } from '../../store'
import { useT } from '../../lib/i18n'
import { aiErrorMessage } from '../../lib/aiErrors'
import { hasKey } from '../../lib/ai/core'
import { recalculateFoods } from '../../lib/ai/estimate'
import { recalcLines, recalcPatches, recalcText } from '../../lib/recalc'
import { toast } from '../../lib/toast'
import { MEALS, type FoodEntry, type Macros, type Meal } from '../../types'
import { Icon, MacroLines } from '../../components/ui'
import { Button } from '../../components/Button'
import { Chips } from '../../components/Chips'

type Scope = 'day' | Meal
type Patch = ReturnType<typeof recalcPatches>[number]

/**
 * Re-estimates the foods of a day, or of one meal, with the AI chosen in Settings: each food goes by its name and
 * portion as logged, the sheet shows the old and new calories, and Apply replaces the values (with Undo). Copy as text
 * puts the same foods on the clipboard, to check them with another AI.
 */
export function RecalcSheet({ entries, onDone }: { entries: readonly FoodEntry[]; onDone: () => void }) {
  const { t, n } = useT()
  const settings = useStore((s) => s.settings)
  const updateEntry = useStore((s) => s.updateEntry)
  const meals = MEALS.filter((m) => entries.some((e) => e.meal === m))
  const [scope, setScope] = useState<Scope>('day')
  const request = useRef(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [patches, setPatches] = useState<Patch[] | null>(null)

  const chosen = useMemo(() => (scope === 'day' ? entries : entries.filter((e) => e.meal === scope)), [entries, scope])
  const lines = useMemo(() => recalcLines(chosen), [chosen])
  const keyed = hasKey(settings)

  const pick = (s: Scope) => {
    if (scope === s) return
    request.current++
    setBusy(false)
    setScope(s)
    setPatches(null)
    setError('')
  }

  const run = async () => {
    if (busy || !lines.length) return
    const id = ++request.current
    setBusy(true)
    setError('')
    setPatches(null)
    try {
      const items = await recalculateFoods(
        settings,
        lines.map((l) => l.text),
      )
      if (id === request.current) setPatches(recalcPatches(lines, items))
    } catch (e) {
      if (id === request.current) setError(aiErrorMessage(e, t))
    } finally {
      if (id === request.current) setBusy(false)
    }
  }

  const copy = async () => {
    const groups = (scope === 'day' ? meals : [scope]).map((m) => ({
      title: t(m),
      entries: chosen.filter((e) => e.meal === m),
    }))
    try {
      await navigator.clipboard.writeText(recalcText(t('recalcCopyIntro'), groups))
      toast(t('recalcCopied'))
    } catch {
      toast(t('copyFailed'))
    }
  }

  const apply = (list: readonly Patch[]) => {
    const before = list.map(({ entry }) => entry)
    for (const { entry, macros } of list) updateEntry(entry.id, macros)
    onDone()
    toast(t('recalcApplied', { n: list.length }), {
      label: t('undo'),
      run: () => {
        for (const e of before) updateEntry(e.id, macrosOf(e))
      },
    })
  }

  // One row per food and portion: a food logged twice shows once, ×2, with both copies' calories.
  // A background refresh recreates entry objects. Accept unchanged data, never apply an old estimate to edited food.
  const byId = new Map(patches?.map((patch) => [patch.entry.id, patch]))
  const stale =
    patches &&
    (chosen.length !== patches.length ||
      chosen.some((e) => {
        const old = byId.get(e.id)?.entry
        return (
          !old ||
          old.meal !== e.meal ||
          old.amount !== e.amount ||
          old.name !== e.name ||
          old.kcal !== e.kcal ||
          old.protein !== e.protein ||
          old.fat !== e.fat ||
          old.carbs !== e.carbs ||
          old.fiber !== e.fiber
        )
      }))
  const rows = patches && !stale && lines.map((l) => ({ line: l, patch: byId.get(l.entries[0]!.id) }))
  const oldTotal = chosen.reduce((s, e) => s + e.kcal, 0)
  const newTotal = patches?.reduce((s, p) => s + p.macros.kcal, 0) ?? 0

  return (
    <div className="recalc">
      {meals.length > 1 && (
        <Chips
          label={t('recalcWhat')}
          value={scope}
          onChange={pick}
          options={[{ value: 'day', label: t('wholeDay') }, ...meals.map((m) => ({ value: m as Scope, label: t(m) }))]}
        />
      )}
      {!keyed && <p className="notice">{t('aiNoKey')}</p>}
      <div className="recalc-actions">
        <Button className="btn primary" onPress={() => void run()} isDisabled={busy || !keyed || !lines.length}>
          <Icon name="sparkles" filled size={18} /> {busy ? t('aiEstimating') : t('recalcRun')}
        </Button>
        <Button className="btn soft" onPress={() => void copy()} isDisabled={!lines.length}>
          <Icon name="copy" size={18} /> {t('copyAsText')}
        </Button>
      </div>
      {stale && (
        <p role="alert" className="notice">
          {t('recalcChanged')}
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <p className="sr-only" role="status">
        {busy ? t('aiEstimating') : ''}
      </p>
      {busy && (
        <div className="ai-loading" aria-hidden="true">
          <span className="loader" />
        </div>
      )}
      {!busy && rows && patches && (
        <>
          <ul className="entries recalc-list">
            {rows.map(({ line, patch }) => {
              const [e] = line.entries
              if (!e || !patch) return null
              const count = line.entries.length
              const original = line.entries.reduce((sum, item) => sum + item.kcal, 0)
              const changed = Math.round(patch.macros.kcal * count) !== Math.round(original)
              return (
                <li key={line.text} className="recalc-row">
                  <span className="entry-main">
                    <span className="entry-title">
                      <span className="entry-name">{e.name}</span>
                      {count > 1 && <span className="added-count num">×{count}</span>}
                    </span>
                    {e.amount && <span className="muted small">{e.amount}</span>}
                    <MacroLines m={times(patch.macros, count)} />
                  </span>
                  <span className="recalc-kcal num">
                    {changed && <s className="muted">{n(original)}</s>}
                    <strong>{n(patch.macros.kcal * count)}</strong>
                  </span>
                </li>
              )
            })}
          </ul>
          <p className="recalc-total num">
            {t('kcal')}: <s className="muted">{n(oldTotal)}</s> <strong>{n(newTotal)}</strong>
          </p>
          <Button className="btn primary block" onPress={() => apply(patches)}>
            {t('recalcApply', { n: patches.length })}
          </Button>
        </>
      )}
    </div>
  )
}

const macrosOf = (e: FoodEntry): Macros => ({
  kcal: e.kcal,
  protein: e.protein,
  carbs: e.carbs,
  fat: e.fat,
  fiber: e.fiber,
})

const times = (m: Required<Macros>, k: number): Required<Macros> => ({
  kcal: m.kcal * k,
  protein: m.protein * k,
  carbs: m.carbs * k,
  fat: m.fat * k,
  fiber: m.fiber * k,
})
