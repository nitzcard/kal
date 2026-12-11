import { lazy, Suspense, useMemo, useRef, useState, type TouchEvent } from 'react'
import { useStore } from '../store'
import { useT } from '../lib/i18n'
import { addDays, formatLong, todayKey } from '../lib/date'
import { computeTargets } from '../lib/tdee'
import { MEALS, type FoodEntry, type Meal } from '../types'
import { Icon, MacroBar, MacroLines, Ring } from '../components/ui'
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

const AddFood = lazy(loadAddFood)

const SWIPE_MIN = 60
const EDGE = 24

export default function Diary({
  date,
  setDate,
  goSettings,
}: {
  date: string
  setDate: (d: string) => void
  goSettings: () => void
}) {
  const { t, n, lang } = useT()
  const entries = useStore((s) => s.entries)
  const weights = useStore((s) => s.weights)
  const profile = useStore((s) => s.profile)
  const addEntries = useStore((s) => s.addEntries)
  const updateEntry = useStore((s) => s.updateEntry)
  const deleteEntry = useStore((s) => s.deleteEntry)
  const [adding, setAdding] = useState<Meal | null>(null)
  const [editing, setEditing] = useState<FoodEntry | null>(null)
  const [asking, setAsking] = useState(false)
  // What the copy sheet copies: one meal, or the whole day ('day').
  const [copying, setCopying] = useState<Meal | 'day' | null>(null)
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
  const rtl = lang === 'he'
  // Content follows the finger: swipe left goes forward in LTR, right in RTL.
  const swipeForward = (dx: number) => dx < 0 !== rtl

  // Horizontal swipe on the day body steps one day, like flipping a page.
  // While the finger drags, the body follows it and an arrow badge shows where it leads, so it can't be mistaken for
  // the browser's own back/forward swipe (which starts at the screen edge, so edge touches are ignored).
  const swipeStart = useRef<{ x: number; y: number } | null>(null)
  const [dragX, setDragX] = useState(0)
  const endSwipe = () => {
    swipeStart.current = null
    setDragX(0)
  }
  const onTouchStart = (e: TouchEvent) => {
    const touch = e.touches[0]
    const edge = touch && (touch.clientX < EDGE || touch.clientX > window.innerWidth - EDGE)
    swipeStart.current = touch && !edge ? { x: touch.clientX, y: touch.clientY } : null
  }
  const onTouchMove = (e: TouchEvent) => {
    const start = swipeStart.current
    const touch = e.touches[0]
    if (!start || !touch) return
    const dx = touch.clientX - start.x
    const horizontal = Math.abs(dx) > 12 && Math.abs(dx) >= Math.abs(touch.clientY - start.y) * 1.5
    setDragX(horizontal ? dx : 0)
  }
  const onTouchEnd = (e: TouchEvent) => {
    const start = swipeStart.current
    endSwipe()
    const end = e.changedTouches[0]
    if (!start || !end) return
    const dx = end.clientX - start.x
    const dy = end.clientY - start.y
    // Ignore short or mostly-vertical gestures so normal scrolling never changes the day.
    if (Math.abs(dx) < SWIPE_MIN || Math.abs(dx) < Math.abs(dy) * 1.5) return
    const forward = swipeForward(dx)
    goTo(addDays(date, forward ? 1 : -1))
  }
  const dayEntries = useMemo(
    () => entries.filter((e) => e.date === date).toSorted((a, b) => a.createdAt - b.createdAt),
    [entries, date],
  )
  const totals = dayEntries.reduce(
    (s, e) => ({
      kcal: s.kcal + e.kcal,
      protein: s.protein + e.protein,
      carbs: s.carbs + e.carbs,
      fat: s.fat + e.fat,
      fiber: s.fiber + (e.fiber ?? 0),
    }),
    { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 },
  )
  const targets = useMemo(() => computeTargets(profile, entries, weights, date), [profile, entries, weights, date])
  const remaining = targets.kcal - totals.kcal

  const labelOf = (d: string) =>
    d === today ? t('today') : d === addDays(today, -1) ? t('yesterday') : formatLong(d, lang)
  const dayLabel = labelOf(date)
  const mealLabel = (meal: Meal) => (lang === 'en' ? t(meal).toLowerCase() : t(meal))
  const copySource =
    copying === null ? [] : copying === 'day' ? dayEntries : dayEntries.filter((e) => e.meal === copying)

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
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onTouchCancel={endSwipe}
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
        <section className="card summary">
          <Ring value={totals.kcal} max={targets.kcal}>
            <strong className="big num">{n(totals.kcal)}</strong>
            <span className="muted">{t('eaten')}</span>
          </Ring>
          <div className="summary-side">
            <div className="kv">
              <span className="muted">{remaining >= 0 ? t('remaining') : t('over')}</span>
              <strong className="num">
                {n(Math.abs(remaining))} <small>{t('kcal')}</small>
              </strong>
            </div>
            <div className="kv">
              <span className="muted">{t('target')}</span>
              <strong className="num">
                {n(targets.kcal)} <small>{t('kcal')}</small>
              </strong>
            </div>
            {/* Maintenance with no custom target: TDEE equals the target, so it would only repeat it. */}
            {Math.round(targets.tdee) !== targets.kcal && (
              <div className="kv">
                <span className="muted">{t('tdee')}</span>
                <strong className="num">
                  {n(targets.tdee)} <small>{t('kcal')}</small>
                </strong>
              </div>
            )}
          </div>
          <div className="macros">
            <MacroBar
              label={t('proteinMinShort')}
              value={totals.protein}
              target={targets.protein}
              color="var(--teal)"
            />
            <MacroBar label={t('fiberMinShort')} value={totals.fiber} target={targets.fiber} color="var(--leaf)" />
            <div className="macro-plain">
              <span>{t('carbs')}</span>
              <strong className="num">
                <bdi>{n(totals.carbs)}</bdi> {t('g')}
              </strong>
            </div>
            <div className="macro-plain">
              <span>{t('fat')}</span>
              <strong className="num">
                <bdi>{n(totals.fat)}</bdi> {t('g')}
              </strong>
            </div>
            <Button className="today-chip ask-chip" onPress={() => setAsking(true)}>
              <Icon name="sparkles" filled size={14} />
              {t('askDay')}
            </Button>
          </div>
        </section>

        {MEALS.map((meal) => {
          const list = dayEntries.filter((e) => e.meal === meal)
          const kcal = list.reduce((s, e) => s + e.kcal, 0)
          const mealName = mealLabel(meal)
          return (
            <section key={meal} className="card meal">
              <h2 className="meal-title">
                <Button
                  className="meal-head"
                  onPress={() => setAdding(meal)}
                  aria-label={t('addToMeal', { meal: mealName })}
                >
                  <span className="meal-name">{t(meal)}</span>
                  {list.length > 0 && (
                    <span className="muted num">
                      {n(kcal)} {t('kcal')}
                    </span>
                  )}
                  <span className="meal-plus">
                    <Icon name="plus" size={20} />
                  </span>
                </Button>
                {list.length > 0 && (
                  <Button
                    className="icon-btn meal-copy"
                    onPress={() => setCopying(meal)}
                    aria-label={t('copyMeal', { meal: mealName })}
                  >
                    <Icon name="copy" size={18} />
                  </Button>
                )}
              </h2>
              {list.length > 0 && (
                <ul className="entries">
                  {list.map((e) => (
                    <li key={e.id}>
                      <Button className="entry" onPress={() => setEditing(e)}>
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
        })}
        {dayEntries.length > 0 && (
          <Button className="btn soft block" onPress={() => setCopying('day')}>
            <Icon name="copy" size={18} />
            {t('copyDay')}
          </Button>
        )}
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
        title={copying === 'day' ? t('copyDay') : t('copyMeal', { meal: copying ? mealLabel(copying) : '' })}
      >
        {copying && (
          <CopyForm count={copySource.length} meal={copying === 'day' ? undefined : copying} onCopy={copyTo} />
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
          />
        )}
      </Sheet>
    </div>
  )
}
