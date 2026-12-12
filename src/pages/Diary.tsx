import { lazy, Suspense, useMemo, useState } from 'react'
import { useStore } from '../store'
import { useT } from '../lib/i18n'
import { addDays, formatLong, todayKey } from '../lib/date'
import { computeTargets } from '../lib/tdee'
import { MEALS, type FoodEntry, type Meal } from '../types'
import { Icon } from '../components/ui'
import { Sheet } from '../components/Sheet'
import { loadAddFood } from '../lib/lazyParts'
import { defaultMeal } from '../lib/meal'
import { EditEntryForm } from './EntryForm'
import { CopyForm } from './CopyForm'
import { copyEntries } from '../lib/copy'
import { toast } from '../lib/toast'
import { Button } from '../components/Button'
import { DateButton } from '../components/DatePicker'
import { PageTitle } from '../components/PageTitle'
import { InstallBanner } from '../components/InstallBanner'
import { AskSheet } from '../components/AskSheet'
import { dayReport } from '../lib/insights'
import { sumMacros } from '../lib/macros'
import { useDaySwipe, SWIPE_MIN } from './diary/useDaySwipe'
import { DaySummary } from './diary/DaySummary'
import { MealCard } from './diary/MealCard'
import { DayThoughts } from './diary/DayThoughts'

const AddFood = lazy(loadAddFood)

export default function Diary({
  date,
  setDate,
  goSettings,
}: {
  date: string
  setDate: (d: string) => void
  goSettings: () => void
}) {
  const { t, lang } = useT()
  const entries = useStore((s) => s.entries)
  const weights = useStore((s) => s.weights)
  const profile = useStore((s) => s.profile)
  const addEntries = useStore((s) => s.addEntries)
  const updateEntry = useStore((s) => s.updateEntry)
  const deleteEntry = useStore((s) => s.deleteEntry)
  const [adding, setAdding] = useState<Meal | null>(null)
  const [editing, setEditing] = useState<FoodEntry | null>(null)
  const [asking, setAsking] = useState(false)
  // What the copy sheet copies: one food (from its Edit entry sheet), or the whole day ('day').
  const [copying, setCopying] = useState<FoodEntry | 'day' | null>(null)
  // Direction of the last user-initiated day change: 1 = forward (newer day), -1 = back.
  const [dir, setDir] = useState<1 | -1>(1)

  const today = todayKey()
  // Every day change goes through here so the body slides the way the user moved.
  // Future days are never reachable.
  const goTo = (next: string) => {
    const target = next > today ? today : next
    if (target === date) return
    setDir(target > date ? 1 : -1)
    setDate(target)
  }
  // Mirror the slide in RTL, where "forward" points left.
  const slide = (lang === 'he' ? -1 : 1) * dir
  const { dragX, swipeForward, handlers } = useDaySwipe(lang === 'he', (forward) =>
    goTo(addDays(date, forward ? 1 : -1)),
  )
  const dayEntries = useMemo(
    () => entries.filter((e) => e.date === date).toSorted((a, b) => a.createdAt - b.createdAt),
    [entries, date],
  )
  const totals = sumMacros(dayEntries)
  const targets = useMemo(() => computeTargets(profile, entries, weights, date), [profile, entries, weights, date])

  const labelOf = (d: string) =>
    d === today ? t('today') : d === addDays(today, -1) ? t('yesterday') : formatLong(d, lang)
  const dayLabel = labelOf(date)
  const mealLabel = (meal: Meal) => (lang === 'en' ? t(meal).toLowerCase() : t(meal))
  const copySource = copying === null ? [] : copying === 'day' ? dayEntries : [copying]

  const copyTo = (to: string, meal?: Meal) => {
    const copies = copyEntries(copySource, to, meal)
    setCopying(null)
    addEntries(copies)
    const where = labelOf(to)
    toast(
      t('copiedFoods', {
        n: copies.length,
        d: lang === 'en' && to >= addDays(today, -1) ? where.toLowerCase() : where,
      }),
      {
        label: t('undo'),
        run: () => copies.forEach((c) => deleteEntry(c.id)),
      },
    )
  }

  const removeEntry = (entry: FoodEntry) => {
    deleteEntry(entry.id)
    // Re-adding the same object keeps its id and createdAt, so it returns to the same spot.
    toast(t('entryDeleted', { name: entry.name }), { label: t('undo'), run: () => addEntries([entry]) })
  }

  return (
    <div className="page">
      <PageTitle hidden>{t('navDiary')}</PageTitle>
      <InstallBanner />
      <header className="date-nav">
        <Button className="icon-btn" onPress={() => goTo(addDays(date, -1))} aria-label={t('prevDay')}>
          <Icon name="prev" />
        </Button>
        <div className="date-center">
          <DateButton
            className="date-title"
            label={t('chooseDate', { d: dayLabel })}
            value={date}
            max={today}
            onChange={goTo}
          >
            <span key={date} className="date-text">
              {dayLabel}
            </span>
          </DateButton>
          {/* Second line always shows the full date; the back-to-today chip joins it on past days. */}
          <div key={date} className="date-sub">
            <small className="muted">{formatLong(date, lang)}</small>
            {date !== today && (
              <Button className="today-chip" onPress={() => goTo(today)}>
                {t('backToToday')}
                <Icon name="next" size={14} />
              </Button>
            )}
          </div>
        </div>
        <Button
          className="icon-btn"
          onPress={() => goTo(addDays(date, 1))}
          isDisabled={date >= today}
          aria-label={t('nextDay')}
        >
          <Icon name="next" />
        </Button>
      </header>

      {!profile && (
        <div className="card callout">
          <div>
            <strong>{t('setupTitle')}</strong>
            <p className="muted">{t('setupBody')}</p>
          </div>
          <Button className="btn primary" onPress={goSettings}>
            {t('setupCta')}
          </Button>
        </div>
      )}

      {/* Keyed by date: switching day remounts this body so it slides in from the direction of travel. */}
      <div
        key={date}
        className="day-body"
        style={{
          '--slide': slide,
          '--drag': `${Math.round(Math.sign(dragX) * Math.min(Math.abs(dragX) * 0.4, 56))}px`,
        }}
        data-dragging={dragX !== 0 || undefined}
        {...handlers}
      >
        {dragX !== 0 && (
          <span
            className="swipe-cue"
            data-side={dragX > 0 ? 'left' : 'right'}
            data-ready={Math.abs(dragX) >= SWIPE_MIN || undefined}
            data-blocked={swipeForward(dragX) && date >= today ? true : undefined}
            aria-hidden="true"
          >
            <Icon name={swipeForward(dragX) ? 'next' : 'prev'} />
          </span>
        )}
        <DaySummary totals={totals} targets={targets} onAsk={() => setAsking(true)} />

        {MEALS.map((meal) => (
          <MealCard
            key={meal}
            meal={meal}
            label={mealLabel(meal)}
            entries={dayEntries.filter((e) => e.meal === meal)}
            onAdd={() => setAdding(meal)}
            onEdit={setEditing}
          />
        ))}
        {dayEntries.length > 0 && (
          <Button className="btn soft block" onPress={() => setCopying('day')}>
            <Icon name="copy" size={18} />
            {t('copyDay')}
          </Button>
        )}
        <DayThoughts date={date} />
      </div>

      <Button className="fab" onPress={() => setAdding(defaultMeal())} aria-label={t('addFood')}>
        <Icon name="plus" size={28} />
      </Button>

      <Sheet tall open={adding !== null} onClose={() => setAdding(null)} title={t('addFood')}>
        {adding && (
          <Suspense fallback={null}>
            <AddFood date={date} initialMeal={adding} onDone={() => setAdding(null)} />
          </Suspense>
        )}
      </Sheet>

      <AskSheet
        open={asking}
        onClose={() => setAsking(false)}
        title={t('askDayTitle')}
        question={t('askDayQuestion')}
        data={() => dayReport(useStore.getState(), date)}
      />

      <Sheet
        open={copying !== null}
        onClose={() => setCopying(null)}
        title={copying === 'day' ? t('copyDay') : t('copyFood', { name: copying?.name ?? '' })}
      >
        {copying && (
          <CopyForm count={copySource.length} meal={copying === 'day' ? undefined : copying.meal} onCopy={copyTo} />
        )}
      </Sheet>

      <Sheet open={editing !== null} onClose={() => setEditing(null)} title={t('editEntry')}>
        {editing && (
          <EditEntryForm
            entry={editing}
            onSave={(patch) => {
              updateEntry(editing.id, patch)
              setEditing(null)
            }}
            onDelete={() => {
              removeEntry(editing)
              setEditing(null)
            }}
            onCopy={() => {
              setCopying(editing)
              setEditing(null)
            }}
            onDuplicate={() => {
              const copy = copyEntries([editing], editing.date)
              addEntries(copy)
              setEditing(null)
              toast(t('addedOneMore', { name: editing.name }), {
                label: t('undo'),
                run: () => copy.forEach((c) => deleteEntry(c.id)),
              })
            }}
          />
        )}
      </Sheet>
    </div>
  )
}
