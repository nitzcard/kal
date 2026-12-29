import { useT } from '../../lib/i18n'
import { groupSame } from '../../lib/group'
import type { FoodEntry, Meal } from '../../types'
import { Icon, MacroLines } from '../../components/ui'
import { Button } from '../../components/Button'
import { DensityChips } from '../../components/DensityChips'
import { gramsIn } from '../../lib/history'

/** One meal of the day: its head adds food, its rows open the entry. The same food twice is one row, "Egg ×2". */
export function MealCard({
  meal,
  label,
  entries,
  onAdd,
  onOpen,
}: {
  meal: Meal
  /** The meal's name inside a sentence ("lunch" in English). */
  label: string
  entries: FoodEntry[]
  onAdd: () => void
  onOpen: (e: FoodEntry) => void
}) {
  const { t, n } = useT()
  const kcal = entries.reduce((s, e) => s + e.kcal, 0)
  const calories = entries.length ? `${n(kcal)} ${t('kcal')}` : ''
  const addLabel = t('addToMeal', { meal: label })
  return (
    <section className="card meal">
      <h2 className="meal-title">
        <Button className="meal-head" onPress={onAdd} aria-label={calories ? `${addLabel} ${calories}` : addLabel}>
          <span className="meal-name">{t(meal)}</span>
          {calories && <span className="muted num"> {calories}</span>}
          <span className="meal-plus">
            <Icon name="plus" size={20} />
          </span>
        </Button>
      </h2>
      {entries.length > 0 && (
        <ul className="entries">
          {groupSame(entries).map(({ entry: e, count, total }) => (
            <li key={e.id}>
              <Button className="entry" onPress={() => onOpen(e)}>
                <span className="entry-main">
                  <span className="entry-title">
                    <span className="entry-name">{e.name}</span>
                    {count > 1 && <span className="added-count num">×{count}</span>}
                  </span>
                  <span className="food-meta muted small">
                    {e.amount && <bdi className="food-meta-text">{e.amount}</bdi>}
                    <DensityChips m={e} grams={gramsIn(e.amount)} />
                  </span>
                  <MacroLines m={e.fiber === undefined ? { ...total, fiber: undefined } : total} />
                </span>
                <span className="entry-kcal num">{n(total.kcal)}</span>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
