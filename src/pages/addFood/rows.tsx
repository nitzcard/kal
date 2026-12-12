import { useContext } from 'react'
import { useStore } from '../../store'
import { useT } from '../../lib/i18n'
import { builtIn } from '../../lib/foods'
import { toast } from '../../lib/toast'
import { gramsIn, type HistoryFood } from '../../lib/history'
import type { SavedFood } from '../../types'
import { Icon } from '../../components/ui'
import { Button } from '../../components/Button'
import { portionsTzameret } from '../../lib/tzameret'
import { AddedContext, byWeight, lastGrams, quickPortion, type NewFood, type Per100 } from './food'

/** "×2" on a food's row once it was added more than once while the sheet is open. */
export function AddedCount({ n }: { n?: number }) {
  return n && n > 1 ? <span className="added-count num">×{n}</span> : null
}

/** Takes back one copy of a food added while the sheet is open; absent until there is one. */
function RemoveOne({ name, n }: { name: string; n?: number }) {
  const { t } = useT()
  const removeOne = useContext(AddedContext)
  if (!n) return null
  return (
    <Button className="icon-btn small" aria-label={t('removeOne', { name })} onPress={() => removeOne(name)}>
      <Icon name="minus" size={16} />
    </Button>
  )
}

/** A tap logs the food at once (quickPortion); the pencil opens the gram picker first. */
export function ResultList({
  title,
  rows,
  counts,
  onPick,
  onAdd,
}: {
  title?: string
  rows: Per100[]
  counts: ReadonlyMap<string, number>
  onPick: (r: Per100) => void
  onAdd: (i: NewFood) => void
}) {
  const { t, n, lang } = useT()
  /** A Tzameret food waits for its named portions (a tub, a pita), as the gram picker would start on one. */
  const quickAdd = async (r: Per100) => {
    const entries = useStore.getState().entries
    const portions =
      r.tzCode && !r.portions?.length && !lastGrams(entries, r.name)
        ? await portionsTzameret(r.tzCode, lang).catch(() => [])
        : r.portions
    onAdd(quickPortion(r, entries, n, t('g'), portions))
  }
  return (
    <div>
      {title && <h3 className="list-title">{title}</h3>}
      <ul className="results">
        {rows.map((r) => (
          <li key={r.key} className="saved-row">
            <Button className="entry" onPress={() => void quickAdd(r)}>
              <span className="entry-main">
                <span className="entry-name">{r.name}</span>
                <span className="muted small">
                  {r.brand ? `${r.brand} · ` : ''}
                  {n(r.kcal)} {t('kcal')} {t('per100')}
                </span>
              </span>
              <AddedCount n={counts.get(r.name)} />
            </Button>
            <RemoveOne name={r.name} n={counts.get(r.name)} />
            <Button className="icon-btn small" aria-label={`${t('setAmount')}: ${r.name}`} onPress={() => onPick(r)}>
              <Icon name="pencil" size={16} />
            </Button>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Saved foods. A tap adds one as it was saved; one with a known weight also has a pencil for the gram picker. */
export function MyFoods({
  rows,
  counts,
  onPick,
  onAdd,
}: {
  rows: SavedFood[]
  counts: ReadonlyMap<string, number>
  onPick: (r: Per100) => void
  onAdd: (i: NewFood) => void
}) {
  const { t, n } = useT()
  const saveFood = useStore((s) => s.saveFood)
  const deleteFood = useStore((s) => s.deleteFood)

  const press = (f: SavedFood) => {
    const { name, amount, kcal, protein, carbs, fat, fiber = 0 } = f
    onAdd({ name, amount, kcal, protein, carbs, fat, fiber, source: 'ai' })
  }

  const remove = (f: SavedFood) => {
    deleteFood(f.id)
    toast(t('foodRemoved', { name: f.name }), { label: t('undo'), run: () => saveFood(f) })
  }

  return (
    <div>
      <h3 className="list-title">{t('myFoods')}</h3>
      <ul className="results">
        {rows.map((f) => (
          <li key={f.id} className="saved-row">
            <Button className="entry" onPress={() => press(f)}>
              <span className="entry-main">
                <span className="entry-name">{f.name}</span>
                <span className="muted small">
                  {f.amount ? `${f.amount} · ` : ''}
                  {n(f.kcal)} {t('kcal')}
                </span>
              </span>
              <AddedCount n={counts.get(f.name)} />
            </Button>
            <RemoveOne name={f.name} n={counts.get(f.name)} />
            {f.grams && (
              <Button
                className="icon-btn small"
                aria-label={`${t('setAmount')}: ${f.name}`}
                onPress={() => onPick(byWeight(f.id, f.name, f, f.grams!, 'ai'))}
              >
                <Icon name="pencil" size={16} />
              </Button>
            )}
            <Button className="icon-btn small" aria-label={`${t('unsaveFood')}: ${f.name}`} onPress={() => remove(f)}>
              <Icon name="trash" size={16} />
            </Button>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** A tap logs the food again with the same portion. */
export function HistoryList({
  rows,
  counts,
  onPick,
  onCount,
  onAdd,
  onHide,
}: {
  rows: HistoryFood[]
  onHide: (e: HistoryFood, at?: number) => void
  counts: ReadonlyMap<string, number>
  onPick: (r: Per100) => void
  onCount: (e: HistoryFood) => void
  onAdd: (i: NewFood) => void
}) {
  const { t, n } = useT()
  const remove = (e: HistoryFood) => {
    onHide(e)
    toast(t('foodRemoved', { name: e.name }), { label: t('undo'), run: () => onHide(e, 0) })
  }
  return (
    <div>
      <h3 className="list-title">{t('history')}</h3>
      <ul className="results">
        {rows.map((e) => {
          const grams = gramsIn(e.amount)
          return (
            <li key={e.id} className="saved-row">
              <Button
                className="entry"
                onPress={() => {
                  const { name, amount, kcal, protein, carbs, fat, fiber, source } = e
                  onAdd({ name, amount, kcal, protein, carbs, fat, fiber, source })
                }}
              >
                <span className="entry-main">
                  <span className="entry-name">{e.name}</span>
                  <span className="muted small">
                    {e.amount ? `${e.amount} · ` : ''}
                    {n(e.kcal)} {t('kcal')}
                  </span>
                </span>
                <AddedCount n={counts.get(e.name)} />
              </Button>
              <RemoveOne name={e.name} n={counts.get(e.name)} />
              <Button
                className="icon-btn small"
                aria-label={`${t('setAmount')}: ${e.name}`}
                onPress={() => {
                  if (!grams) return onCount(e)
                  onPick({ ...byWeight(`h-${e.id}`, e.name, e, grams, e.source), tzCode: builtIn(e.name)?.tzCode })
                }}
              >
                <Icon name="pencil" size={16} />
              </Button>
              <Button className="icon-btn small" aria-label={t('removeFromHistory')} onPress={() => remove(e)}>
                <Icon name="trash" size={16} />
              </Button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
