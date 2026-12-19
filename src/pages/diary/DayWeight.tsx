import { useMemo, useRef, useState } from 'react'
import { Form } from 'react-aria-components'
import { useStore } from '../../store'
import { useT } from '../../lib/i18n'
import { weightEntrySchema } from '../../schema'
import { weightTrend } from '../../lib/tdee'
import { useFormErrors } from '../../lib/formErrors'
import { toast } from '../../lib/toast'
import { NumberField } from '../../components/Field'
import { Icon } from '../../components/ui'

/**
 * The day's weigh-in, one row in the diary: typed in place and saved when the field is left or Enter is pressed (no
 * Save button). Emptying it removes that day's weigh-in, with Undo. The trend weight for the day sits beside it.
 */
export function DayWeight({ date }: { date: string }) {
  const { t, n } = useT()
  const weights = useStore((s) => s.weights)
  const saved = weights.find((w) => w.date === date)?.kg
  const [kg, setKg] = useState<number | ''>(saved ?? '')
  const { errors, check } = useFormErrors()
  const form = useRef<HTMLFormElement>(null)

  // A weigh-in that changed elsewhere (Progress, another device, the AI) shows up here.
  const [shown, setShown] = useState(saved)
  if (shown !== saved) {
    setShown(saved)
    setKg(saved ?? '')
  }

  const trend = useMemo(() => weightTrend(weights).findLast((w) => w.date <= date), [weights, date])

  const save = () => {
    const { setWeight, deleteWeight } = useStore.getState()
    if (kg === '') {
      if (saved === undefined) return
      deleteWeight(date)
      toast(t('weighInDeleted'), { label: t('undo'), run: () => setWeight(date, saved) })
      return
    }
    const row = weightEntrySchema.safeParse({ date, kg: Math.round(kg * 100) / 100 })
    if (form.current && !check(form.current, row.success ? {} : { kg: t('errWeight') })) return
    if (row.success && row.data.kg !== saved) setWeight(date, row.data.kg)
  }

  return (
    // Leaving the field (focus moving out of the row) saves it.
    <div className="card day-weight" onBlur={save}>
      <Icon name="scale" size={20} />
      <Form
        ref={form}
        validationBehavior="aria"
        validationErrors={errors}
        onSubmit={(e) => {
          e.preventDefault()
          // Enter is "done": the keyboard goes, and leaving the field saves it.
          const field = document.activeElement
          if (field instanceof HTMLElement) field.blur()
        }}
      >
        <NumberField label={t('weightTitle')} name="kg" value={kg} onChange={setKg} suffix={t('kg')} />
      </Form>
      {trend && (
        <span className="muted small num day-weight-trend">
          {t('trend')} {n(trend.trend, 1)}
        </span>
      )}
    </div>
  )
}
