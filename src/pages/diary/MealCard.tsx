import { useT } from '../../lib/i18n'
import { groupSame } from '../../lib/group'
import type { FoodEntry, Meal } from '../../types'
import { Icon, MacroLines } from '../../components/ui'
import { Button } from '../../components/Button'

/** One meal of the day: its head adds food, its rows open the entry. The same food twice is one row, "Egg ×2". */
export function MealCard({
  meal,
  label,
  entries,
  onAdd,
  onEdit,
}: {
  meal: Meal
  /** The meal's name inside a sentence ("lunch" in English). */
  label: string
  entries: FoodEntry[]
  onAdd: () => void
  onEdit: (e: FoodEntry) => void
}) {
  const { t, n } = useT()
  const kcal = entries.reduce((s, e) => s + e.kcal, 0)
  return (
    <section className="card meal">
      <h2 className="meal-title">
        <Button className="meal-head" onPress={onAdd} aria-label={t('addToMeal', { meal: label })}>
          <span className="meal-name">{t(meal)}</span>
          {entries.length > 0 && (
            <span className="muted num">
              {n(kcal)} {t('kcal')}
            </span>
          )}
          <span className="meal-plus">
            <Icon name="plus" size={20} />
          </span>
        </Button>
      </h2>
      {entries.length > 0 && (
        <ul className="entries">
          {groupSame(entries).map(({ entry: e, count, total }) => (
            <li key={e.id}>
              <Button className="entry" onPress={() => onEdit(e)}>
                <span className="entry-main">
                  <span className="entry-title">
                    <span className="entry-name">{e.name}</span>
                    {count > 1 && <span className="added-count num">×{count}</span>}
                  </span>
                  {e.amount && <span className="muted small">{e.amount}</span>}
                  <MacroLines m={total} />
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
