import { lazy, Suspense, useMemo, useState } from 'react'
import { useStore } from '../store'
import { useT } from '../lib/i18n'
import { addDays, formatShort, formatWithYear, formatWeekdayShort, todayKey } from '../lib/date'
import { computeTargets } from '../lib/tdee'
import { MEALS, type FoodEntry, type Meal } from '../types'
import { Icon } from '../components/ui'
import { Sheet } from '../components/Sheet'
import { loadAddFood, loadRecalc } from '../lib/lazyParts'
import { defaultMeal } from '../lib/meal'
import { EditEntryForm } from './EntryForm'
import { copyEntries } from '../lib/copy'
import { toast } from '../lib/toast'
import { Button } from '../components/Button'
import { DateButton } from '../components/DatePicker'
import { PageTitle } from '../components/PageTitle'
import { QuickActions } from '../components/QuickActions'
import { InstallBanner } from '../components/InstallBanner'
import { AskSheet } from '../components/AskSheet'
import { dayReport } from '../lib/insights'
import { sumMacros } from '../lib/macros'
import { useDaySwipe, SWIPE_MIN } from './diary/useDaySwipe'
import { DaySummary } from './diary/DaySummary'
import { MealCard } from './diary/MealCard'
import { DayThoughts } from './diary/DayThoughts'
import { DayWeight } from './diary/DayWeight'

const AddFood = lazy(loadAddFood)
const RecalcSheet = lazy(async () => ({ default: (await loadRecalc()).RecalcSheet }))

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
  const [recalc, setRecalc] = useState(false)
  // Direction of the last user-initiated day change: 1 = forward (newer day), -1 = back.
  const [dir, setDir] = useState<1 | -1>(1)

  const today = todayKey()
  // Every day change goes through here so the body slides the way the user moved.
  // Future days are never reachable.
  const goTo = (next: string) => {
    const target = next > today ? today : next
    if (target === date) return
    // The day's body is replaced: leave its field first, so a weight still being typed is saved to its own day.
    const field = document.activeElement
    if (field instanceof HTMLElement && field.closest('.day-body')) field.blur()
    setDir(target > date ? 1 : -1)
    setDate(target)
  }
  // Mirror the slide in RTL, where "forward" points left.
  const slide = (lang === 'he' ? -1 : 1) * dir
  const { dragX, swipeForward, handlers } = useDaySwipe(lang === 'he', (forward) =>
    goTo(addDays(date, forward ? 1 : -1)),
  )
  // A drag toward tomorrow from today is locked: the body stays put and only the faded arrow shows.
  const dragBlocked = dragX !== 0 && swipeForward(dragX) && date >= today
  const dragShift = dragBlocked ? 0 : Math.round(Math.sign(dragX) * Math.min(Math.abs(dragX) * 0.4, 56))
  const dayEntries = useMemo(
    () => entries.filter((e) => e.date === date).toSorted((a, b) => a.createdAt - b.createdAt),
    [entries, date],
  )
  // Days with food, marked in the calendar.
  const loggedDays = useMemo(() => new Set(entries.map((e) => e.date)), [entries])
  const totals = sumMacros(dayEntries)
  const targets = useMemo(() => computeTargets(profile, entries, weights, date), [profile, entries, weights, date])

  const dayLabel = date === today ? t('today') : formatWithYear(date, lang)
  const mealLabel = (meal: Meal) => (lang === 'en' ? t(meal).toLowerCase() : t(meal))
  /**
   * Copies foods of a past day into today's diary (not the clipboard), each into its own meal: no picker. The toast
   * names what went where, with Undo and View (jumps to today).
   */
  const copyToToday = (list: readonly FoodEntry[]) => {
    const copies = copyEntries(list, today)
    addEntries(copies)
    const [only] = copies
    toast(
      copies.length === 1 && only
        ? t('copiedFood', { name: only.name, meal: mealLabel(only.meal) })
        : t('copiedFoods', { n: copies.length }),
      { label: t('undo'), run: () => copies.forEach((c) => deleteEntry(c.id)) },
      { label: t('viewCopy'), run: () => goTo(today) },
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
            marked={loggedDays}
          >
            <span key={date} className="date-text">
              {date === today ? dayLabel : formatShort(date, lang)}
              {date.slice(0, 4) !== today.slice(0, 4) && <small> {date.slice(0, 4)}</small>}
            </span>
            <span className="date-cal">
              <Icon name="calendar" size={18} />
            </span>
          </DateButton>
          {/* Past days use the second line for the shortcut, leaving both arrows clear. */}
          <div key={date} className="date-sub">
            {date === today && <small className="muted">{formatWeekdayShort(date, lang)}</small>}
            {date !== today && (
              <Button className="today-chip" aria-label={t('backToToday')} onPress={() => goTo(today)}>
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
        <QuickActions />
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
          '--drag': `${dragShift}px`,
        }}
        data-dragging={dragX !== 0 || undefined}
        {...handlers}
      >
        {dragX !== 0 && (
          <span
            className="swipe-cue"
            data-side={dragX > 0 ? 'left' : 'right'}
            data-ready={Math.abs(dragX) >= SWIPE_MIN || undefined}
            data-blocked={dragBlocked || undefined}
            aria-hidden="true"
          >
            <Icon name={swipeForward(dragX) ? 'next' : 'prev'} />
          </span>
        )}
        <DaySummary totals={totals} targets={targets} onAsk={() => setAsking(true)} />

        <DayWeight date={date} />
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
          <div className="day-actions">
            {/* Today has nothing to copy to: +1 in a food's Edit entry logs it again. */}
            {date !== today && (
              <Button className="btn soft" onPress={() => copyToToday(dayEntries)}>
                <Icon name="copy" size={18} />
                <span className="btn-label">{t('copyDay')}</span>
              </Button>
            )}
            <Button className="btn soft" onPress={() => setRecalc(true)} aria-label={t('recalcDay')}>
              <Icon name="sparkles" filled size={18} />
              <span className="btn-label">{t('recalcShort')}</span>
            </Button>
          </div>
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

      <Sheet open={recalc} onClose={() => setRecalc(false)} title={t('recalcDay')}>
        {recalc && (
          <Suspense fallback={null}>
            <RecalcSheet entries={dayEntries} onDone={() => setRecalc(false)} />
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
            onCopy={
              date === today
                ? undefined
                : () => {
                    copyToToday([editing])
                    setEditing(null)
                  }
            }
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
