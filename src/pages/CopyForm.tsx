import { useState } from 'react'
import { useT } from '../lib/i18n'
import { todayKey } from '../lib/date'
import type { Meal } from '../types'
import { Button } from '../components/Button'
import { DateField } from '../components/DatePicker'
import { MealSelect } from './EntryForm'

/**
 * Where to copy a meal or a whole day: the day (today first) and, for one meal, which meal it lands in. A whole day
 * keeps each food in its own meal.
 */
export function CopyForm({
  count,
  meal,
  onCopy,
}: {
  count: number
  /** Set when copying one meal; it starts as the same meal. */
  meal?: Meal
  onCopy: (date: string, meal?: Meal) => void
}) {
  const { t } = useT()
  const today = todayKey()
  const [date, setDate] = useState(today)
  const [toMeal, setToMeal] = useState<Meal | undefined>(meal)
  return (
    <div className="stack">
      <DateField label={t('copyToDay')} value={date} max={today} onChange={setDate} />
      {toMeal && <MealSelect value={toMeal} onChange={setToMeal} />}
      <div className="row-end">
        <Button className="btn primary" onPress={() => onCopy(date, toMeal)}>
          {t('copyFoods', { n: count })}
        </Button>
      </div>
    </div>
  )
}
