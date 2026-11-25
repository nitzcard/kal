import { useMemo, useRef, useState, type CSSProperties, type TouchEvent } from 'react'
import { uid, useStore } from '../store'
import { useT } from '../lib/i18n'
import { addDays, formatLong, todayKey } from '../lib/date'
import { computeTargets } from '../lib/tdee'
import { MEALS, type FoodEntry, type Meal } from '../types'
import { Icon, MacroBar, Ring } from '../components/ui'
import { Sheet } from '../components/Sheet'
import AddFood from './AddFood'
import { defaultMeal } from '../lib/meal'
import { EditEntryForm } from './EntryForm'
import { toast } from '../lib/toast'

export default function Diary({ date, setDate, goSettings }: { date: string; setDate: (d: string) => void; goSettings: () => void }) {
  const { t, n, lang } = useT()
  const entries = useStore((s) => s.entries)
  const weights = useStore((s) => s.weights)
  const profile = useStore((s) => s.profile)
  const addEntries = useStore((s) => s.addEntries)
  const updateEntry = useStore((s) => s.updateEntry)
  const deleteEntry = useStore((s) => s.deleteEntry)
  const [adding, setAdding] = useState<Meal | null>(null)
  const [editing, setEditing] = useState<FoodEntry | null>(null)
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

  // Horizontal swipe on the day body steps one day, like flipping a page.
  const swipeStart = useRef<{ x: number; y: number } | null>(null)
  const onTouchStart = (e: TouchEvent) => {
    const touch = e.touches[0]
    swipeStart.current = touch ? { x: touch.clientX, y: touch.clientY } : null
  }
  const onTouchEnd = (e: TouchEvent) => {
    const start = swipeStart.current
    swipeStart.current = null
    const end = e.changedTouches[0]
    if (!start || !end) return
    const dx = end.clientX - start.x
    const dy = end.clientY - start.y
    // Ignore short or mostly-vertical gestures so normal scrolling never changes the day.
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return
    // Content follows the finger: swipe left goes forward in LTR, right in RTL.
    const forward = (dx < 0) !== rtl
    goTo(addDays(date, forward ? 1 : -1))
  }
  const dayEntries = useMemo(() => entries.filter((e) => e.date === date).toSorted((a, b) => a.createdAt - b.createdAt), [entries, date])
  const totals = dayEntries.reduce(
    (s, e) => ({ kcal: s.kcal + e.kcal, protein: s.protein + e.protein, carbs: s.carbs + e.carbs, fat: s.fat + e.fat, fiber: s.fiber + (e.fiber ?? 0) }),
    { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 },
  )
  const targets = useMemo(() => computeTargets(profile, entries, weights, date), [profile, entries, weights, date])
  const remaining = targets.kcal - totals.kcal

  const dayLabel = date === today ? t('today') : date === addDays(today, -1) ? t('yesterday') : formatLong(date, lang)

  const copyYesterday = (meal: Meal) => {
    const prev = entries.filter((e) => e.date === addDays(date, -1) && e.meal === meal)
    if (!prev.length) return toast(t('nothingYesterday'))
    const now = Date.now()
    addEntries(prev.map((e, i) => ({ ...e, id: uid(), date, createdAt: now + i })))
  }

  return (
    <div className="page">
      <header className="date-nav">
        <button className="icon-btn" onClick={() => goTo(addDays(date, -1))} aria-label={t('prevDay')}>
          <Icon name="prev" />
        </button>
        <div className="date-center">
          <label className="date-title">
            <span key={date} className="date-text">
              {dayLabel}
            </span>
            <input type="date" value={date} max={today} onChange={(e) => e.target.value && goTo(e.target.value)} aria-label={t('date')} />
          </label>
          {/* Second line is always reserved, so showing or hiding the Today chip never moves the arrows. */}
          <div key={date} className="date-sub">
            {date !== today && (
              <>
                <small className="muted">{formatLong(date, lang)}</small>
                <button className="today-chip" onClick={() => goTo(today)}>
                  {t('today')}
                </button>
              </>
            )}
          </div>
        </div>
        <button className="icon-btn" onClick={() => goTo(addDays(date, 1))} disabled={date >= today} aria-label={t('nextDay')}>
          <Icon name="next" />
        </button>
      </header>

      {!profile && (
        <div className="card callout">
          <div>
            <strong>{t('setupTitle')}</strong>
            <p className="muted">{t('setupBody')}</p>
          </div>
          <button className="btn primary" onClick={goSettings}>
            {t('setupCta')}
          </button>
        </div>
      )}

      {/* Keyed by date: switching day remounts this body so it slides in from the direction of travel. */}
      <div
        key={date}
        className="day-body"
        style={{ '--slide': slide } as CSSProperties}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
        onTouchCancel={() => (swipeStart.current = null)}
      >
        <section className="card summary">
          <Ring value={totals.kcal} max={targets.kcal}>
            <strong className="big num">{n(Math.abs(remaining))}</strong>
            <span className="muted">{remaining >= 0 ? t('remaining') : t('over')}</span>
          </Ring>
          <div className="summary-side">
            <div className="kv">
              <span className="muted">{t('eaten')}</span>
              <strong className="num">
                {n(totals.kcal)} <small>{t('kcal')}</small>
              </strong>
            </div>
            <div className="kv">
              <span className="muted">{t('target')}</span>
              <strong className="num">
                {n(targets.kcal)} <small>{t('kcal')}</small>
              </strong>
            </div>
            <div className="kv">
              <span className="muted">{t('tdee')}</span>
              <strong className="num">
                {n(targets.tdee)} <small>{t('kcal')}</small>
              </strong>
            </div>
          </div>
          <div className="macros">
            <MacroBar label={t('proteinMinShort')} value={totals.protein} target={targets.protein} color="var(--accent)" />
            <MacroBar label={t('fiberMinShort')} value={totals.fiber} target={targets.fiber} color="var(--accent)" />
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
          </div>
        </section>

        {MEALS.map((meal) => {
          const list = dayEntries.filter((e) => e.meal === meal)
          const kcal = list.reduce((s, e) => s + e.kcal, 0)
          return (
            <section key={meal} className="card meal">
              <header className="meal-head">
                <h3>{t(meal)}</h3>
                <span className="muted num">
                  {n(kcal)} {t('kcal')}
                </span>
                <button className="icon-btn small" onClick={() => copyYesterday(meal)} title={t('copyYesterday')} aria-label={t('copyYesterday')}>
                  <Icon name="copy" size={18} />
                </button>
                <button className="btn soft small" onClick={() => setAdding(meal)}>
                  <Icon name="plus" size={18} /> {t('add')}
                </button>
              </header>
              {list.length === 0 ? (
                <p className="muted empty">{t('emptyMeal')}</p>
              ) : (
                <ul className="entries">
                  {list.map((e) => (
                    <li key={e.id}>
                      <button className="entry" onClick={() => setEditing(e)}>
                        <span className="entry-main">
                          <span className="entry-name">{e.name}</span>
                          <span className="muted small">
                            {e.amount ? `${e.amount} · ` : ''}
                            {t('protein')} {n(e.protein)} · {t('fiber')} {n(e.fiber ?? 0)}
                          </span>
                        </span>
                        <span className="entry-kcal num">{n(e.kcal)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )
        })}

      </div>

      <button className="fab" onClick={() => setAdding(defaultMeal())} aria-label={t('addFood')}>
        <Icon name="plus" size={28} />
      </button>

      <Sheet open={adding !== null} onClose={() => setAdding(null)} title={t('addFood')}>
        {adding && (
          <AddFood
            date={date}
            initialMeal={adding}
            onDone={() => setAdding(null)}
          />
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
              deleteEntry(editing.id)
              setEditing(null)
            }}
          />
        )}
      </Sheet>
    </div>
  )
}
