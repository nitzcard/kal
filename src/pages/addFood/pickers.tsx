import { useEffect, useRef, useState } from 'react'
import { useStore } from '../../store'
import { useT } from '../../lib/i18n'
import { portionsTzameret, type TzPortion } from '../../lib/tzameret'
import type { Macros } from '../../types'
import { Icon, MacroLines } from '../../components/ui'
import { NumberField } from '../../components/Field'
import { Button } from '../../components/Button'
import { Chips } from '../../components/Chips'
import { scaleMacros } from '../../lib/macros'
import { wantedGrams, type WantedAmount } from '../../lib/amountQuery'
import { countedText } from '../../lib/countedAmount'
import { lastGrams, portionAmount, startPortion, type NewFood, type Per100 } from './food'

/** The amount page's top line: back to the search, and the food's name (with brand or barcode under it). */
function PageHead({ name, note, onBack }: { name: string; note?: string; onBack: () => void }) {
  const { t } = useT()
  return (
    <div className="amount-head">
      <Button className="icon-btn" aria-label={t('backToSearch')} onPress={onBack}>
        <Icon name="prev" />
      </Button>
      <div className="amount-title">
        <h3>{name}</h3>
        {note && <p className="muted small">{note}</p>}
      </div>
    </div>
  )
}

/**
 * Values for one serving or unit with no weight: choose how many were eaten. A counted unit ("פרוסה") is counted in itself,
 * so 2 is 2 slices; a unit that is a whole portion ("גמבה בינונית אחת") is counted as servings of it.
 */
export function ServingPicker({
  name,
  values,
  unit,
  start = 1,
  onBack,
  onAdd,
}: {
  name: string
  /** The values of one. */
  values: Macros
  /** One unit's name in both numbers, or a whole portion's own amount (a history row's), else "1 serving". */
  unit?: string | { one: string; many: string }
  /** How many to start on. */
  start?: number
  onBack: () => void
  onAdd: (i: NewFood & { amount: string }) => void
}) {
  const { t, n } = useT()
  const [count, setCount] = useState<number | ''>(start)
  const f = count || 0
  const m = scaleMacros(values, f)
  const label = typeof unit === 'object' ? unit.many : t('servings')
  const amount = (c: number) =>
    typeof unit === 'object'
      ? countedText(c, unit, n)
      : c === 1
        ? (unit ?? t('oneServing'))
        : unit
          ? `${n(c)} × ${unit}`
          : t('servingsN', { n: n(c) })
  return (
    <div className="tab-body">
      <PageHead
        name={name}
        note={typeof unit === 'object' ? `${countedText(1, unit, n)} · ${n(values.kcal)} ${t('kcal')}` : undefined}
        onBack={onBack}
      />
      <Chips
        label={label}
        value={count === '' ? null : `s${count}`}
        onChange={(v) => setCount(Number(v.slice(1)))}
        options={[...new Set([0.5, 1, 1.5, 2, 3, start])]
          .toSorted((a, b) => a - b)
          .map((c) => ({ value: `s${c}`, label: n(c, Number.isInteger(c) ? 0 : 1) }))}
      />
      <NumberField label={label} value={count} onChange={setCount} step="0.5" />
      <div className="portion-summary">
        <strong className="big num">{n(m.kcal)}</strong> <span className="muted">{t('kcal')}</span>
      </div>
      <Button
        className="btn primary block"
        isDisabled={!count}
        onPress={() => onAdd({ ...m, name, amount: amount(Number(count)), source: 'manual' })}
      >
        {t('add')}
      </Button>
    </div>
  )
}

/** The food's portions, with the typed amount's typical one (a tablespoon of 15 g) added when the food lists none. */
function withWanted(want: WantedAmount | undefined, rows: TzPortion[], serving: number, lang: string) {
  const wanted = want && wantedGrams(want, rows, serving, lang)
  const portion = wanted?.portion ?? null
  return { wanted, rows: portion && !rows.includes(portion) ? [...rows, portion] : rows }
}

export function PortionPicker({
  food,
  want,
  onBack,
  onAdd,
}: {
  food: Per100
  /** The amount typed before the food in search ("2 כפות"): the page starts on it, in grams. */
  want?: WantedAmount
  onBack: () => void
  onAdd: (i: NewFood & { amount: string }) => void
}) {
  const { t, n, lang } = useT()
  const [first] = useState(() => withWanted(want, food.portions ?? [], food.serving, lang))
  const [portions, setPortions] = useState<TzPortion[]>(first.rows)
  /** The weight logged the last time this food was eaten. */
  const [last] = useState(() => lastGrams(useStore.getState().entries, food.name))
  /** The named portion chosen, while the grams still match it. */
  const [portion, setPortion] = useState<TzPortion | null>(() =>
    first.wanted ? first.wanted.portion : startPortion(food.portions ?? [], last),
  )
  const [grams, setGrams] = useState<number | ''>(first.wanted?.grams ?? last ?? portion?.grams ?? food.serving)
  const touched = useRef(false)
  /** How many of the chosen portion the grams make (2 × 35 g = 2), 0 when they are not a whole number of it. */
  const count = portion && grams ? Math.round((grams / portion.grams) * 100) / 100 : 0
  const unit = portion && count >= 1 && Number.isInteger(count) ? portion : null

  useEffect(() => {
    const ctrl = new AbortController()
    if (food.tzCode)
      void portionsTzameret(food.tzCode, lang, ctrl.signal).then(
        (fetched) => {
          if (ctrl.signal.aborted) return
          // The portion the food was last logged in (a history row's slice) stays first, beside Tzameret's own.
          const own = food.portions ?? []
          const all = [...own, ...fetched.filter((p) => !own.some((o) => o.label === p.label))]
          const { wanted, rows } = withWanted(want, all, food.serving, lang)
          setPortions(rows)
          if (touched.current) return
          // The typed amount, now in the food's own portion (its own tablespoon); else the usual portion.
          if (wanted) {
            setPortion(wanted.portion)
            setGrams(wanted.grams)
            return
          }
          const start = startPortion(rows, last)
          if (start) {
            setPortion(start)
            setGrams(start.grams)
          }
        },
        () => {},
      )
    return () => ctrl.abort()
  }, [food.tzCode, food.serving, food.portions, want, lang, last])

  const chooseGrams = (g: number | '') => {
    touched.current = true
    setGrams(g)
  }
  const f = (grams || 0) / 100
  const m = scaleMacros(food, f)
  return (
    <div className="tab-body">
      <PageHead name={food.name} note={[food.brand, food.barcode].filter(Boolean).join(' · ')} onBack={onBack} />
      <Chips
        label={t('grams')}
        value={unit ? `p${portions.indexOf(unit)}` : grams === '' ? null : `g${grams}`}
        onChange={(v) => {
          const p = v.startsWith('p') ? portions[Number(v.slice(1))] : undefined
          setPortion(p ?? null)
          chooseGrams(p ? p.grams : Number(v.slice(1)))
        }}
        options={[
          ...portions.map((p, i) => ({ value: `p${i}`, label: `${p.label} · ${n(p.grams)} ${t('g')}` })),
          ...[...new Set([food.serving, 50, 100, 150, 200])]
            .toSorted((a, b) => a - b)
            .map((g) => ({
              value: `g${g}`,
              label: `${n(g)} ${t('g')}`,
            })),
        ]}
      />
      <NumberField label={t('grams')} value={grams} onChange={chooseGrams} suffix={t('g')} />
      <div className="portion-summary">
        <div>
          <strong className="big num">{n(m.kcal)}</strong> <span className="muted">{t('kcal')}</span>
        </div>
        <MacroLines m={food.fiber === undefined ? { ...m, fiber: undefined } : m} />
      </div>
      <Button
        className="btn primary block"
        isDisabled={!grams}
        onPress={() =>
          onAdd({
            ...m,
            name: food.name,
            amount: portionAmount(Number(grams), unit, n, t('g')),
            source: food.source,
          })
        }
      >
        {t('add')}
      </Button>
    </div>
  )
}
