import { useState } from 'react'
import { useT } from '../lib/i18n'
import { type FoodEntry } from '../types'
import { Form } from 'react-aria-components'
import { NumberField, TextField } from '../components/Field'
import { useFormErrors, type FormErrors } from '../lib/formErrors'
import { Button } from '../components/Button'
import { Icon, MacroLines } from '../components/ui'

export type EntryDraft = Pick<FoodEntry, 'name' | 'amount' | 'kcal' | 'protein' | 'carbs' | 'fat' | 'fiber'>

export default function EntryForm({ onSave }: { onSave: (d: EntryDraft) => void }) {
  const { t } = useT()
  const [name, setName] = useState('')
  const [amount, setAmount] = useState('')
  const [kcal, setKcal] = useState<number | ''>('')
  const [protein, setProtein] = useState<number | ''>('')
  const [carbs, setCarbs] = useState<number | ''>('')
  const [fat, setFat] = useState<number | ''>('')
  const [fiber, setFiber] = useState<number | ''>('')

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
      <TextField label={t('name')} name="name" maxLength={500} value={name} onChange={setName} isRequired autoFocus />
      <TextField label={t('amount')} name="amount" maxLength={200} value={amount} onChange={setAmount} />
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
      <Button type="submit" className="btn primary block">
        {t('save')}
      </Button>
    </Form>
  )
}

export function EntryDetails({
  entry,
  onDelete,
  onCopy,
  onDuplicate,
}: {
  entry: FoodEntry
  onDelete: () => void
  onCopy?: () => void
  onDuplicate: () => void
}) {
  const { t, n } = useT()
  return (
    <div className="form">
      <div className="entry-details">
        <h3>{entry.name}</h3>
        <p className="muted">
          {t(entry.meal)}
          {entry.amount && (
            <>
              {' '}
              · <bdi>{entry.amount}</bdi>
            </>
          )}
        </p>
        <strong>
          {n(entry.kcal)} {t('kcal')}
        </strong>
        <MacroLines m={entry} />
      </div>
      <div className="row-end">
        <Button className="btn danger-ghost tight" aria-label={t('delete')} onPress={onDelete}>
          <Icon name="trash" size={18} />
        </Button>
        <Button className="btn soft tight" aria-label={t('addOneMore')} onPress={onDuplicate}>
          <span className="num" dir="ltr">
            +1
          </span>
        </Button>
        {onCopy && (
          <Button className="btn soft tight" aria-label={t('copy')} onPress={onCopy}>
            {t('copyShort')}
          </Button>
        )}
      </div>
    </div>
  )
}
