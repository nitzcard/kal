import { useState, type ReactNode } from 'react'
import { useT } from '../lib/i18n'
import { MEALS, type FoodEntry, type Meal } from '../types'
import { Form } from 'react-aria-components'
import { NumberField, TextField } from '../components/Field'
import { useFormErrors, type FormErrors } from '../lib/formErrors'
import { Button } from '../components/Button'
import { Select } from '../components/Select'
import { Icon } from '../components/ui'

export type EntryDraft = Pick<FoodEntry, 'name' | 'amount' | 'kcal' | 'protein' | 'carbs' | 'fat' | 'fiber'>

/**
 * Food + nutrition fields for a manual or edited entry. It doesn't know about
 * meals: callers that need more fields (e.g. <MealSelect>) pass them as
 * children, which render next to "amount", and own that state themselves.
 */
export default function EntryForm({
  initial,
  onSave,
  onDelete,
  onCopy,
  onDuplicate,
  children,
}: {
  initial?: Partial<EntryDraft>
  onSave: (d: EntryDraft) => void
  onDelete?: () => void
  /** Shown as a copy button beside delete: copy this entry to today, same meal, at once. */
  onCopy?: () => void
  /** Shown as "+1" beside delete: log one more of this entry in the same meal and day. */
  onDuplicate?: () => void
  children?: ReactNode
}) {
  const { t } = useT()
  const [name, setName] = useState(initial?.name ?? '')
  const [amount, setAmount] = useState(initial?.amount ?? '')
  const [kcal, setKcal] = useState<number | ''>(initial?.kcal ?? '')
  const [protein, setProtein] = useState<number | ''>(initial?.protein ?? '')
  const [carbs, setCarbs] = useState<number | ''>(initial?.carbs ?? '')
  const [fat, setFat] = useState<number | ''>(initial?.fat ?? '')
  const [fiber, setFiber] = useState<number | ''>(initial?.fiber ?? '')

  const macroKcal = (protein || 0) * 4 + (carbs || 0) * 4 + (fat || 0) * 9
  const { errors, check } = useFormErrors()

  return (
    <Form
      className="form"
      validationBehavior="aria"
      validationErrors={errors}
      onSubmit={(e) => {
        e.preventDefault()
        const next: FormErrors = {}
        if (!name.trim()) next.name = t('errName')
        if (kcal === '' && macroKcal <= 0) next.kcal = t('errKcal')
        if (!check(e.currentTarget, next)) return
        onSave({
          name: name.trim(),
          amount: amount.trim() || undefined,
          kcal: Math.round(kcal === '' ? macroKcal : kcal),
          protein: protein || 0,
          carbs: carbs || 0,
          fat: fat || 0,
          fiber: fiber === '' ? undefined : fiber,
        })
      }}
    >
      <TextField
        label={t('name')}
        name="name"
        maxLength={500}
        value={name}
        onChange={setName}
        isRequired
        autoFocus={!initial?.name}
      />
      <div className={children ? 'grid2' : undefined}>
        <TextField label={t('amount')} name="amount" maxLength={200} value={amount} onChange={setAmount} />
        {children}
      </div>
      <NumberField
        label={t('calories')}
        name="kcal"
        value={kcal}
        onChange={setKcal}
        suffix={t('kcal')}
        placeholder={macroKcal ? String(Math.round(macroKcal)) : ''}
      />
      <div className="grid2">
        <NumberField label={t('protein')} value={protein} onChange={setProtein} suffix={t('g')} />
        <NumberField label={t('carbs')} value={carbs} onChange={setCarbs} suffix={t('g')} />
        <NumberField label={t('fat')} value={fat} onChange={setFat} suffix={t('g')} />
        <NumberField label={t('fiber')} value={fiber} onChange={setFiber} suffix={t('g')} />
      </div>
      <div className="row-end">
        {onDelete && (
          <Button className="btn danger-ghost tight" aria-label={t('delete')} onPress={onDelete}>
            <Icon name="trash" size={18} />
          </Button>
        )}
        {onDuplicate && (
          <Button className="btn soft tight" aria-label={t('addOneMore')} onPress={onDuplicate}>
            <span className="num" dir="ltr">
              +1
            </span>
          </Button>
        )}
        {onCopy && (
          <Button className="btn soft tight" aria-label={t('copy')} onPress={onCopy}>
            {t('copyShort')}
          </Button>
        )}
        <Button type="submit" className={onDelete ? 'btn primary' : 'btn primary grow'}>
          {t('save')}
        </Button>
      </div>
    </Form>
  )
}

export function MealSelect({ value, onChange }: { value: Meal; onChange: (m: Meal) => void }) {
  const { t } = useT()
  return (
    <Select
      label={t('meal')}
      value={value}
      onChange={onChange}
      options={MEALS.map((m) => ({ value: m, label: t(m) }))}
    />
  )
}

/** Edit an existing entry: the nutrition form plus a meal picker. */
export function EditEntryForm({
  entry,
  onSave,
  onDelete,
  onCopy,
  onDuplicate,
}: {
  entry: FoodEntry
  onSave: (patch: EntryDraft & { meal: Meal }) => void
  onDelete: () => void
  /** Copies it to today, same meal (only offered on past days). */
  onCopy?: () => void
  /** Logs one more of it, in the same meal. */
  onDuplicate?: () => void
}) {
  const [meal, setMeal] = useState<Meal>(entry.meal)
  return (
    <EntryForm
      initial={entry}
      onSave={(d) => onSave({ ...d, meal })}
      onDelete={onDelete}
      onCopy={onCopy}
      onDuplicate={onDuplicate}
    >
      <MealSelect value={meal} onChange={setMeal} />
    </EntryForm>
  )
}
