import { useStore } from '../../store'
import { useT } from '../../lib/i18n'
import { toast } from '../../lib/toast'
import { gramsIn, type HistoryFood } from '../../lib/history'
import type { SavedFood } from '../../types'
import { Icon } from '../../components/ui'
import { Button } from '../../components/Button'
import { DensityChips } from '../../components/DensityChips'
import type { NewFood, Per100 } from './food'

/** "×2" on a food's row once it was added more than once while the sheet is open. */
export function AddedCount({ n }: { n?: number }) {
  return n && n > 1 ? <span className="added-count num">×{n}</span> : null
}

/** A tap opens the amount step (grams or a named portion), where Add logs it: a new food is never logged blind. */
export function ResultList({
  title,
  rows,
  counts,
  onPick,
}: {
  title?: string
  rows: Per100[]
  counts: ReadonlyMap<string, number>
  onPick: (r: Per100) => void
}) {
  const { t, n } = useT()
  return (
    <div>
      {title && <h3 className="list-title">{title}</h3>}
      <ul className="results">
        {rows.map((r) => (
          <li key={r.key} className="saved-row">
            <Button className="entry" onPress={() => onPick(r)}>
              <span className="entry-main">
                <span className="entry-title">
                  <span className="entry-name">{r.name}</span>
                  <AddedCount n={counts.get(r.name)} />
                </span>
                <span className="food-meta muted small">
                  <span className="food-meta-text">
                    {r.brand && (
                      <>
                        <bdi>{r.brand}</bdi> ·{' '}
                      </>
                    )}
                    {n(r.kcal)} {t('kcal')} {t('per100')}
                  </span>
                  <DensityChips m={r} grams={100} kcal={false} />
                </span>
              </span>
            </Button>
          </li>
        ))}
      </ul>
    </div>
  )
}

/**
 * Saved foods. A tap adds one as it was saved, or opens its amount page on the amount typed in search; one with a known
 * weight also has a pencil for the gram picker.
 */
export function MyFoods({
  rows,
  counts,
  confirm,
  onOpen,
  onAdd,
}: {
  rows: SavedFood[]
  counts: ReadonlyMap<string, number>
  /** An amount was typed in search: a tap opens the amount page on it, to confirm, instead of adding. */
  confirm: boolean
  onOpen: (f: NewFood & { id?: string }) => void
  onAdd: (i: NewFood) => void
}) {
  const { t, n } = useT()
  const saveFood = useStore((s) => s.saveFood)
  const deleteFood = useStore((s) => s.deleteFood)

  const saved = (f: SavedFood): NewFood & { id: string } => {
    const { id, name, kcal, protein, carbs, fat, fiber = 0 } = f
    // A weight saved apart from the amount ("1 bowl", 250 g) is the amount page's to start on.
    const amount = f.grams && !gramsIn(f.amount) ? `${f.amount ? `${f.amount} ` : ''}(${f.grams} g)` : f.amount
    return { id, name, amount, kcal, protein, carbs, fat, fiber, source: 'ai' }
  }
  const press = (f: SavedFood) => {
    if (confirm) {
      onOpen(saved(f))
      return
    }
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
                <span className="entry-title">
                  <span className="entry-name">{f.name}</span>
                  <AddedCount n={counts.get(f.name)} />
                </span>
                <span className="food-meta muted small">
                  <span className="food-meta-text">
                    {f.amount && (
                      <>
                        <bdi>{f.amount}</bdi> ·{' '}
                      </>
                    )}
                    {n(f.kcal)} {t('kcal')}
                  </span>
                  <DensityChips m={f} grams={f.grams ?? gramsIn(f.amount)} />
                </span>
              </span>
            </Button>
            {f.grams && (
              <Button
                className="icon-btn circle"
                aria-label={`${t('setAmount')}: ${f.name}`}
                onPress={() => onOpen(saved(f))}
              >
                <Icon name="pencil" size={18} />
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

/**
 * A tap logs the food again with the same portion, or opens its amount page on the amount typed in search; the pencil
 * opens the amount page.
 */
export function HistoryList({
  rows,
  counts,
  confirm,
  onOpen,
  onAdd,
  onHide,
}: {
  rows: HistoryFood[]
  onHide: (e: HistoryFood, at?: number) => void
  counts: ReadonlyMap<string, number>
  /** An amount was typed in search: a tap opens the amount page on it, to confirm, instead of adding. */
  confirm: boolean
  onOpen: (e: HistoryFood) => void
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
        {rows.map((e) => (
          <li key={e.id} className="saved-row">
            <Button
              className="entry"
              onPress={() => {
                if (confirm) {
                  onOpen(e)
                  return
                }
                const { name, amount, kcal, protein, carbs, fat, fiber, source } = e
                onAdd({ name, amount, kcal, protein, carbs, fat, fiber, source })
              }}
            >
              <span className="entry-main">
                <span className="entry-title">
                  <span className="entry-name">{e.name}</span>
                  <AddedCount n={counts.get(e.name)} />
                </span>
                <span className="food-meta muted small">
                  <span className="food-meta-text">
                    {e.amount && (
                      <>
                        <bdi>{e.amount}</bdi> ·{' '}
                      </>
                    )}
                    {n(e.kcal)} {t('kcal')}
                  </span>
                  <DensityChips m={e} grams={gramsIn(e.amount)} />
                </span>
              </span>
            </Button>
            <Button className="icon-btn circle" aria-label={`${t('setAmount')}: ${e.name}`} onPress={() => onOpen(e)}>
              <Icon name="pencil" size={18} />
            </Button>
            <Button className="icon-btn small" aria-label={t('removeFromHistory')} onPress={() => remove(e)}>
              <Icon name="trash" size={16} />
            </Button>
          </li>
        ))}
      </ul>
    </div>
  )
}
