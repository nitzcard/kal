import { useT } from '../../lib/i18n'
import type { FoodEntry, Meal } from '../../types'
import { Icon, MacroLines } from '../../components/ui'
import { Button } from '../../components/Button'

/** One meal of the day: its head adds food (and copies the meal once it has some), its rows open the entry. */
export function MealCard({
  meal,
  label,
  entries,
  onAdd,
  onCopy,
  onEdit,
}: {
  meal: Meal
  /** The meal's name inside a sentence ("lunch" in English). */
  label: string
  entries: FoodEntry[]
  onAdd: () => void
  onCopy: () => void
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
        {entries.length > 0 && (
          <Button className="icon-btn meal-copy" onPress={onCopy} aria-label={t('copyMeal', { meal: label })}>
            <Icon name="copy" size={18} />
          </Button>
        )}
      </h2>
      {entries.length > 0 && (
        <ul className="entries">
          {entries.map((e) => (
            <li key={e.id}>
              <Button className="entry" onPress={() => onEdit(e)}>
                <span className="entry-main">
                  <span className="entry-name">{e.name}</span>
                  {e.amount && <span className="muted small">{e.amount}</span>}
                  <MacroLines m={e} />
                </span>
                <span className="entry-kcal num">{n(e.kcal)}</span>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
