import { useEffect, useRef, useState } from 'react'
import { useStore } from '../../store'
import { useT } from '../../lib/i18n'
import { portionsTzameret, searchTzameret, type TzPortion } from '../../lib/tzameret'
import type { Macros } from '../../types'
import { Icon, MacroLines } from '../../components/ui'
import { NumberField } from '../../components/Field'
import { Button } from '../../components/Button'
import { Chips } from '../../components/Chips'
import { Select } from '../../components/Select'
import { scalePortion } from '../../lib/macros'
import { countsPieces, isUnitLabel, UNIT_GRAMS, wantedGrams, type WantedAmount } from '../../lib/amountQuery'
import { typicalPiece } from '../../lib/pieceWeight'
import { countedText, unitForms } from '../../lib/countedAmount'
import { gramsText, lastGrams, portionAmount, startPortion, type NewFood, type Per100 } from './food'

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
  /** A count in full: 1.5 and 0.25, not rounded to 2 and 0.3. */
  const nCount = (c: number) => n(c, 2, 0)
  const [count, setCount] = useState<number | ''>(start)
  const f = count || 0
  const m = scalePortion(values, f)
  const label = typeof unit === 'object' ? unit.many : t('servings')
  const amount = (c: number) =>
    typeof unit === 'object'
      ? countedText(c, unit, n)
      : c === 1
        ? (unit ?? t('oneServing'))
        : unit
          ? `${nCount(c)} × ${unit}`
          : t('servingsN', { n: nCount(c) })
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
          .map((c) => ({ value: `s${c}`, label: nCount(c) }))}
      />
      <NumberField label={label} value={count} onChange={setCount} step="0.5" selectOnClick />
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
function withWanted(want: WantedAmount | undefined, rows: TzPortion[], food: Per100, lang: string) {
  const piece = countsPieces(want) ? typicalPiece(food.name) : null
  const wanted = want && wantedGrams(want, rows, food.servingUnknown ? null : food.serving, lang, piece)
  const portion = wanted?.portion ?? null
  return { wanted, rows: portion && !rows.includes(portion) ? [...rows, portion] : rows }
}

/** A unit Tzameret weighs one of ("יחידה", "יחידה בינונית"), not a spoon, plate or package. */
const isUnit = (p: TzPortion) => !p.pack && /^(?:יחידה|unit|(?:very )?(?:small|medium|large) unit)/iu.test(p.label)

/**
 * The food's portions in Tzameret: by its code, or, for a count of pieces of a food with no code and no weight of one
 * (a logged "קשיו"), the units of the food Tzameret finds by its name.
 */
async function fetchPortions(food: Per100, lang: string, signal: AbortSignal) {
  if (food.tzCode) return portionsTzameret(food.tzCode, lang, signal)
  const [found] = await searchTzameret(food.name, lang, signal)
  return found ? (await portionsTzameret(found.id, lang, signal)).filter(isUnit) : []
}

export function PortionPicker({
  food,
  want,
  onBack,
  onAdd,
  onEstimate,
}: {
  food: Per100
  /** The amount typed before the food in search ("2 כפות"): the page starts on it, in grams. */
  want?: WantedAmount
  onBack: () => void
  onAdd: (i: NewFood & { amount: string }) => void
  /** Asks the AI about the typed amount, when the weight of one piece is unknown. */
  onEstimate?: () => void
}) {
  const { t, n, lang } = useT()
  const [first] = useState(() => withWanted(want, food.portions ?? [], food, lang))
  const [portions, setPortions] = useState<TzPortion[]>(first.rows)
  /** The weight logged the last time this food was eaten. */
  const [last] = useState(() => lastGrams(useStore.getState().entries, food.name))
  /** The named portion chosen, while the grams still match it. */
  const [portion, setPortion] = useState<TzPortion | null>(() =>
    first.wanted ? first.wanted.portion : startPortion(food.portions ?? [], last),
  )
  const [grams, setGrams] = useState<number | ''>(
    first.wanted ? (first.wanted.grams ?? '') : (last ?? portion?.grams ?? food.serving),
  )
  /** A count of pieces whose weight of one isn't known (yet): Tzameret is still asked, then the AI is offered. */
  const [unknown, setUnknown] = useState(first.wanted?.grams === null)
  const [looking, setLooking] = useState(
    () =>
      !!food.tzCode || (countsPieces(want) && !typicalPiece(food.name) && !(food.portions ?? []).some((p) => !p.pack)),
  )
  const [measure, setMeasure] = useState<TzPortion | null>(null)
  const touched = useRef(false)
  /** How many of the chosen portion the grams make (2 × 35 g = 2), 0 when they are not a whole number of it. */
  const count = portion && grams ? Math.round((grams / portion.grams) * 100) / 100 : 0
  const unit = portion && count >= 1 && Number.isInteger(count) ? portion : null

  useEffect(() => {
    if (!looking) return undefined
    const ctrl = new AbortController()
    void fetchPortions(food, lang, ctrl.signal)
      .then(
        (fetched) => {
          if (ctrl.signal.aborted) return
          // The portion the food was last logged in (a history row's slice) stays first, beside Tzameret's own.
          const own = food.portions ?? []
          const all = [...own, ...fetched.filter((p) => !own.some((o) => o.label === p.label))]
          const { wanted, rows } = withWanted(want, all, food, lang)
          setPortions(rows)
          setUnknown(wanted?.grams === null)
          if (touched.current) return
          // The typed amount, now in the food's own portion (its own tablespoon); else the usual portion.
          if (wanted) {
            setPortion(wanted.portion)
            setGrams(wanted.grams ?? '')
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
      .finally(() => !ctrl.signal.aborted && setLooking(false))
    return () => ctrl.abort()
    // oxlint-disable-next-line react-hooks/exhaustive-deps, react/exhaustive-effect-dependencies -- asked once, when the page opens
  }, [])

  const chooseGrams = (g: number | '') => {
    touched.current = true
    setGrams(g)
  }
  const measures = [...portions]
  const piece = wantedGrams(
    { count: 1, unit: 'piece' },
    portions,
    food.servingUnknown ? null : food.serving,
    lang,
    typicalPiece(food.name),
  ).portion
  if (piece && !measures.some((p) => p.label === piece.label)) measures.push({ ...piece, label: t('amountPiece') })
  for (const [id, label] of [
    ['tbsp', t('amountTbsp')],
    ['tsp', t('amountTsp')],
    ['cup', t('amountCup')],
    ['handful', t('amountHandful')],
  ] as const) {
    if (!measures.some((p) => isUnitLabel(id, p.label))) measures.push({ label, grams: UNIT_GRAMS[id] })
  }
  if (measure && !measures.some((p) => p.label === measure.label)) measures.push(measure)
  const quantity = measure && grams !== '' ? Number((grams / measure.grams).toPrecision(6)) : grams
  const m = scalePortion(food, (grams || 0) / 100)
  return (
    <div className="tab-body">
      <PageHead name={food.name} note={[food.brand, food.barcode].filter(Boolean).join(' · ')} onBack={onBack} />
      <Chips
        label={t('grams')}
        value={unit ? `p${portions.indexOf(unit)}` : grams === '' ? null : `g${grams}`}
        onChange={(v) => {
          const p = v.startsWith('p') ? portions[Number(v.slice(1))] : undefined
          setMeasure(null)
          setPortion(p ?? null)
          chooseGrams(p ? p.grams : Number(v.slice(1)))
        }}
        options={[
          ...portions.map((p, i) => ({ value: `p${i}`, label: `${p.label} · ${gramsText(p.grams, n)} ${t('g')}` })),
          ...[...new Set([food.serving, 50, 100, 150, 200])]
            .toSorted((a, b) => a - b)
            .map((g) => ({
              value: `g${g}`,
              label: `${n(g)} ${t('g')}`,
            })),
        ]}
      />
      <div className="amount-measure">
        <NumberField
          key={measure?.label ?? 'g'}
          label={measure?.label ?? t('grams')}
          value={quantity}
          onChange={(value) => chooseGrams(value !== '' && measure ? value * measure.grams : value)}
          suffix={measure ? undefined : t('g')}
          shortUnit={!measure}
          selectOnClick
        />
        <Select
          label={t('amountUnit')}
          hideLabel
          value={measure?.label ?? 'g'}
          options={[{ value: 'g', label: t('grams') }, ...measures.map((p) => ({ value: p.label, label: p.label }))]}
          onChange={(label) => {
            touched.current = true
            const picked = measures.find((p) => p.label === label) ?? null
            setMeasure(picked)
            setPortion(picked)
          }}
        />
      </div>
      {unknown && !looking && !grams && (
        <div className="piece-unknown">
          <span className="muted small">{t('pieceUnknown')}</span>
          {onEstimate && (
            <Button className="btn soft small" onPress={onEstimate}>
              <Icon name="spark" size={16} /> {t('pieceEstimate')}
            </Button>
          )}
        </div>
      )}
      <div className="portion-summary">
        <div>
          <strong className="big num">{n(m.kcal)}</strong> <span className="muted">{t('kcal')}</span>
        </div>
        <MacroLines m={m} />
      </div>
      <Button
        className="btn primary block"
        isDisabled={!grams}
        onPress={() =>
          onAdd({
            ...m,
            name: food.name,
            amount: measure
              ? `${countedText(Number(quantity), unitForms(measure.label, 1), (v) => n(v, 2, 0))} (${gramsText(Number(grams), n)} ${t('g')})`
              : portionAmount(Number(grams), unit, n, t('g')),
            source: food.source,
          })
        }
      >
        {t('add')}
      </Button>
    </div>
  )
}
