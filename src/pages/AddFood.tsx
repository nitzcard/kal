import { useMemo, useState } from 'react'
import { useStore } from '../store'
import { uid } from '../lib/uid'
import { groupSame } from '../lib/group'
import { copyEntries } from '../lib/copy'
import { useT } from '../lib/i18n'
import { round1 } from '../lib/macros'
import { MEALS, type FoodEntry, type Meal } from '../types'
import { Icon } from '../components/ui'
import { Button } from '../components/Button'
import { SegmentedTabs } from '../components/Segmented'
import { Chips } from '../components/Chips'
import { Sheet } from '../components/Sheet'
import EntryForm, { EditEntryForm } from './EntryForm'
import { AiTab } from './addFood/AiTab'
import { SearchTab } from './addFood/SearchTab'
import type { AmountStep, NewFood } from './addFood/food'
import { PortionPicker, ServingPicker } from './addFood/pickers'
import { useBackClose } from '../lib/backClose'

type Mode = 'search' | 'ai' | 'manual'

/** The sheet stays open after adding, so several foods can be logged in a row: the input clears and a bar confirms. */
export default function AddFood({
  date,
  initialMeal,
  onDone,
}: {
  date: string
  initialMeal: Meal
  /** Closes the sheet: the Close button at the bottom. */
  onDone?: () => void
}) {
  const { t, n } = useT()
  const addEntries = useStore((s) => s.addEntries)
  const updateEntry = useStore((s) => s.updateEntry)
  const [meal, setMeal] = useState<Meal>(initialMeal)
  const [mode, setMode] = useState<Mode>('search')
  const deleteEntry = useStore((s) => s.deleteEntry)
  /** What was added while the sheet has been open, across all meals. */
  const [added, setAdded] = useState<FoodEntry[]>([])
  /** The added food whose edit sheet is open. */
  const [editing, setEditing] = useState<FoodEntry | null>(null)
  const [aiCount, setAiCount] = useState(0)
  const [manualCount, setManualCount] = useState(0)
  /** Only the open meal's additions are shown: switching tabs never mixes them. */
  const mine = useMemo(() => added.filter((e) => e.meal === meal), [added, meal])
  /** How many of each food were added to this meal: the bar and the food's own row show "×2". */
  const counts = useMemo(() => {
    const m = new Map<string, number>()
    for (const e of mine) m.set(e.name, (m.get(e.name) ?? 0) + 1)
    return m
  }, [mine])
  /** The amount page: a picked search result (grams), or a logged food without a weight (counted in its unit). */
  const [step, setStep] = useState<AmountStep | null>(null)
  /** Bumped after the amount page adds, so Search starts over with an empty box. */
  const [searchKey, setSearchKey] = useState(0)
  /** Page text handed to Describe when a link had no values the app could read. */
  const [aiText, setAiText] = useState('')

  const removeAdded = (id: string) => {
    deleteEntry(id)
    setAdded((a) => a.filter((x) => x.id !== id))
  }

  const add = (items: NewFood[]) => {
    const now = Date.now()
    const list: FoodEntry[] = items.map((i, idx) => ({
      id: uid(),
      date,
      meal,
      name: i.name,
      amount: i.amount,
      kcal: Math.round(i.kcal),
      protein: round1(i.protein),
      carbs: round1(i.carbs),
      fat: round1(i.fat),
      fiber: i.fiber === undefined ? undefined : round1(i.fiber),
      source: i.source,
      createdAt: now + idx,
    }))
    addEntries(list)
    setAdded((a) => [...a, ...list])
  }

  // The status line is always there, so screen readers announce what appears in it.
  const addedBar = (
    <div className={mine.length ? 'added-bar' : 'sr-only'}>
      <span className="sr-only" role="status">
        {mine.length
          ? t('addedFood', { name: [...counts].map(([name, k]) => (k > 1 ? `${name} ×${k}` : name)).join(', ') })
          : ''}
      </span>
      {mine.length > 0 && (
        <ul className="added-list">
          {/* Newest first, so what was just added is always in sight without scrolling the strip. The same food twice
              is one chip, "Egg ×2": × takes back one copy. The pencil sits by the ×, and the whole chip lights and ripples. */}
          {groupSame(mine)
            .toSorted((a, b) => b.entry.createdAt - a.entry.createdAt)
            .map(({ entry: e, count, total }) => (
              <li key={e.id} className="added-chip" data-ripple-host>
                <Button
                  className="added-item"
                  aria-label={`${t('editEntry')}: ${e.name}`}
                  onPress={() => setEditing(e)}
                >
                  <span className="added-name">{e.name}</span>
                  {count > 1 && <span className="added-times num">×{count}</span>}
                  <span className="added-kcal num">{n(total.kcal)}</span>
                  <span className="added-circle">
                    <Icon name="pencil" size={12} />
                  </span>
                </Button>
                <Button
                  className="added-remove"
                  aria-label={t(count > 1 ? 'removeOne' : 'removeFood', { name: e.name })}
                  onPress={() => removeAdded(e.id)}
                >
                  <span className="added-circle">
                    <Icon name="close" size={12} />
                  </span>
                </Button>
              </li>
            ))}
        </ul>
      )}
    </div>
  )

  const added1 = (i: NewFood) => {
    add([i])
    setStep(null)
    setSearchKey((k) => k + 1)
  }
  const back = () => setStep(null)
  /** To the AI tab, with the text to estimate. */
  const describe = (text: string) => {
    setStep(null)
    setAiText(text)
    setAiCount((c) => c + 1)
    setMode('ai')
  }
  // Back (the phone's button or gesture) on the amount page returns to the search, not out of Add food.
  useBackClose(step !== null, back)

  return (
    <>
      {/* The amount page takes the whole sheet: meals, tabs and the added chips step aside. Search stays mounted under
          it, so Back returns to the same results. */}
      {step &&
        ('food' in step ? (
          <PortionPicker
            food={step.food}
            want={step.want}
            onBack={back}
            onAdd={added1}
            onEstimate={step.want && (() => describe(`${step.want?.count ?? 1} ${step.food.name}`))}
          />
        ) : (
          <ServingPicker
            name={step.counted.name}
            values={step.counted.values}
            unit={step.counted.unit}
            start={step.counted.start}
            onBack={back}
            onAdd={(i) => added1({ ...i, source: step.counted.source })}
          />
        ))}
      <div className="add-food" hidden={step !== null}>
        <div className="add-meal">
          <Chips
            label={t('meal')}
            layout="grid"
            value={meal}
            onChange={setMeal}
            options={MEALS.map((m) => ({ value: m, label: t(m) }))}
          />
        </div>
        {mode !== 'search' && addedBar}
        <SegmentedTabs
          label={t('addMethod')}
          value={mode}
          onChange={setMode}
          tabs={[
            {
              value: 'search',
              icon: 'search',
              label: t('tabSearch'),
              content: (
                <SearchTab
                  key={searchKey}
                  meal={meal}
                  counts={counts}
                  onAdd={(i) => add([i])}
                  onStep={setStep}
                  onDescribe={describe}
                  banner={mode === 'search' ? addedBar : null}
                />
              ),
            },
            {
              value: 'ai',
              icon: 'spark',
              label: t('tabAi'),
              content: (
                <AiTab
                  key={aiCount}
                  autoFocus={aiCount > 0}
                  initialText={aiText}
                  onAdd={(items) => {
                    add(items.map((i) => ({ ...i, source: 'ai' })))
                    setAiText('')
                    setAiCount((c) => c + 1)
                  }}
                />
              ),
            },
            {
              value: 'manual',
              icon: 'plus',
              label: t('tabManual'),
              content: (
                <EntryForm
                  key={manualCount}
                  onSave={(d) => {
                    add([{ ...d, source: 'manual' }])
                    setManualCount((c) => c + 1)
                  }}
                />
              ),
            },
          ]}
        />
        {onDone && (
          <Button className="btn soft block add-done" onPress={onDone}>
            {t('close')}
          </Button>
        )}
      </div>
      <Sheet open={editing !== null} onClose={() => setEditing(null)} title={t('editEntry')}>
        {editing && (
          <EditEntryForm
            entry={editing}
            onSave={(patch) => {
              updateEntry(editing.id, patch)
              setAdded((a) => a.map((x) => (x.id === editing.id ? { ...x, ...patch } : x)))
              setEditing(null)
            }}
            onDelete={() => {
              removeAdded(editing.id)
              setEditing(null)
            }}
            onDuplicate={() => {
              const copy = copyEntries([editing], editing.date)
              addEntries(copy)
              setAdded((a) => [...a, ...copy])
              setEditing(null)
            }}
          />
        )}
      </Sheet>
    </>
  )
}
