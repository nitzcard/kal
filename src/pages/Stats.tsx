import { useMemo, useState } from 'react'
import { useStore } from '../store'
import { useT } from '../lib/i18n'
import { addDays, chartStart, formatLong, formatWithYear, rangeKeys, todayKey } from '../lib/date'
import {
  ADAPTIVE_MIN_LOGGED_DAYS,
  ADAPTIVE_MIN_SPAN,
  ADAPTIVE_WINDOW,
  ADAPTIVE_MIN_WEIGH_INS,
  adaptiveTdee,
  measurementWindow,
  computeTargets,
  totalsByDay,
} from '../lib/tdee'
import { Segmented } from '../components/Segmented'
import { Switch } from '../components/Switch'
import { Button } from '../components/Button'
import { Disclosure } from '../components/Disclosure'
import { Meter } from '../components/Meter'
import { PageTitle } from '../components/PageTitle'
import { QuickActions } from '../components/QuickActions'
import { CaloriesChart, TdeeChart } from '../components/Charts'
import { WeightCard } from './stats/WeightCard'
import { AskSheet } from '../components/AskSheet'
import { rangeReport } from '../lib/insights'
import { meetsProteinMin, proteinPerKg } from '../lib/protein'
import { Icon } from '../components/ui'

type Range = '7' | '30' | '90' | '365' | 'all'

export default function Stats({ openDay }: { openDay: (d: string) => void }) {
  const { t, n, lang } = useT()
  const entries = useStore((s) => s.entries)
  const weights = useStore((s) => s.weights)
  const profile = useStore((s) => s.profile)
  const setProfile = useStore((s) => s.setProfile)
  const [range, setRange] = useState<Range>('30')
  const [showAll, setShowAll] = useState(false)
  const [asking, setAsking] = useState(false)
  const today = todayKey()

  const daily = useMemo(() => totalsByDay(entries), [entries])
  const firstKey = useMemo(() => {
    const keys = [...daily.keys(), ...weights.map((w) => w.date), today].toSorted()
    return keys[0] ?? today
  }, [daily, weights, today])

  const from = range === 'all' ? firstKey : addDays(today, -(Number(range) - 1))
  const keys = useMemo(() => rangeKeys(from, today), [from, today])

  const targetsNow = useMemo(
    () => computeTargets(profile, entries, weights, today, daily),
    [profile, entries, weights, today, daily],
  )

  // The calories chart starts at the first logged day, not at an empty stretch before it.
  const firstFood = useMemo(() => [...daily.keys()].filter((k) => (daily.get(k)?.kcal ?? 0) > 0).toSorted()[0], [daily])
  const chartKeys = useMemo(() => rangeKeys(chartStart(from, firstFood, today), today), [from, firstFood, today])

  const calorieRows = useMemo(
    () =>
      chartKeys.map((k) => ({
        date: k,
        kcal: Math.round(daily.get(k)?.kcal ?? 0),
        tdee: Math.round(computeTargets(profile, entries, weights, k, daily).tdee),
      })),
    [chartKeys, daily, profile, entries, weights],
  )

  const tdeeByDay = useMemo(() => new Map(calorieRows.map((r) => [r.date, r.tdee])), [calorieRows])

  const logged = keys.filter((k) => (daily.get(k)?.kcal ?? 0) > 0)
  const avg = (f: 'kcal' | 'protein' | 'fiber') =>
    logged.length ? logged.reduce((s, k) => s + (daily.get(k)?.[f] ?? 0), 0) / logged.length : 0

  const avgPerKg = proteinPerKg(avg('protein'), targetsNow.weightKg)

  const streak = useMemo(() => {
    let k = (daily.get(today)?.kcal ?? 0) > 0 ? today : addDays(today, -1)
    let c = 0
    while ((daily.get(k)?.kcal ?? 0) > 0) {
      c++
      k = addDays(k, -1)
    }
    return c
  }, [daily, today])

  const tdeeRows = useMemo(() => {
    const out: { date: string; tdee: number; intake: number }[] = []
    const step = keys.length > 120 ? 7 : keys.length > 30 ? 3 : 1
    for (let i = keys.length - 1; i >= 0; i -= step) {
      const k = keys[i]!
      const a = adaptiveTdee(entries, weights, k, ADAPTIVE_WINDOW, daily)
      if (a) out.unshift({ date: k, tdee: Math.round(a.tdee), intake: Math.round(a.avgIntake) })
    }
    return out
  }, [keys, entries, weights, daily])

  const a = targetsNow.adaptive
  const inferred = targetsNow.tdeeSource === 'adaptive'
  const source = inferred
    ? t('tdeeModeMeasured')
    : targetsNow.tdeeSource === 'formula'
      ? t('tdeeModeFormula')
      : t('defaultTdee')
  const progress = useMemo(() => measurementWindow(daily, weights, today), [daily, weights, today])

  return (
    <div className="page">
      <div className="row">
        <PageTitle>{t('statsTitle')}</PageTitle>
        <QuickActions>
          <Button className="btn soft small ask-star" onPress={() => setAsking(true)}>
            <Icon name="sparkles" filled size={16} />
            <span className="ask-star-label">{t('askTrends')}</span>
          </Button>
        </QuickActions>
      </div>

      <section className="card tdee-card">
        <div className="tdee-summary">
          <div aria-live="polite">
            <h2 className="plain">
              {t('todayTdee')} · <span className="tdee-source">{source}</span>
            </h2>
            <strong className="num">{n(targetsNow.tdee)}</strong> <span className="muted small">{t('kcal')}</span>
          </div>
          {a && (
            <div className="tdee-alternative">
              <span className="muted small">{inferred ? t('tdeeModeFormula') : t('tdeeModeMeasured')}</span>
              <strong className="num">{n(inferred ? targetsNow.formula! : a.tdee)}</strong>
            </div>
          )}
        </div>
        <div className="tdee-details">
          <div className="kv">
            <strong>{t('realTdee')}</strong>
            <span className="muted small">{t('rollingWindow', { window: ADAPTIVE_WINDOW })}</span>
          </div>
          {a ? (
            <>
              <Meter
                className="meter"
                barClass="conf"
                label={t('confidence')}
                value={Math.round(a.confidence * 100)}
                valueText={`${Math.round(a.confidence * 100)}%`}
              />
              <span className="muted small">
                {t('confidence')} {Math.round(a.confidence * 100)}% · {a.loggedDays} {t('days')} · {a.weighIns}{' '}
                {t('weighIns')}
              </span>
              <div className="kv">
                <span className="muted">{t('avgIntake')}</span>
                <span className="num">{n(a.avgIntake)}</span>
              </div>
              <div className="kv">
                <span className="muted">{t('weightRate')}</span>
                <span className="num">
                  <bdi dir="ltr">
                    {a.kgPerWeek > 0 ? '+' : a.kgPerWeek < 0 ? '−' : ''}
                    {n(Math.abs(a.kgPerWeek), 2)}
                  </bdi>{' '}
                  {t('kg')}
                </span>
              </div>
            </>
          ) : (
            <>
              <Req label={t('reqDays')} have={progress.complete.length} need={ADAPTIVE_MIN_LOGGED_DAYS} />
              <Req label={t('reqWeighIns')} have={progress.ws.length} need={ADAPTIVE_MIN_WEIGH_INS} />
              <Req label={t('reqSpan')} have={progress.span} need={ADAPTIVE_MIN_SPAN} />
            </>
          )}
        </div>
        {profile && (
          <Switch
            checked={profile.tdeeMode === 'measured'}
            onChange={(v) => setProfile({ ...profile, tdeeMode: v ? 'measured' : 'formula' })}
          >
            <strong>{a ? t('useMeasured') : t('useWhenReady')}</strong>
          </Switch>
        )}
        <Disclosure title={t('howCalculated')}>
          <div className="stack muted small">
            <p>
              {t('tdeeStart', {
                span: ADAPTIVE_MIN_SPAN,
                minW: ADAPTIVE_MIN_WEIGH_INS,
                minDays: ADAPTIVE_MIN_LOGGED_DAYS,
              })}
            </p>
            <p>{t('tdeeRolling', { window: ADAPTIVE_WINDOW, next: ADAPTIVE_WINDOW + 1 })}</p>
            <p>
              {t('tdeeExplain')}
              {progress.skippedDays > 0 && <> {t('skippedDays', { n: progress.skippedDays })}</>}
            </p>
          </div>
        </Disclosure>
      </section>

      <Segmented
        label={t('rangeLabel')}
        value={range}
        onChange={setRange}
        options={[
          { value: '7', label: t('range7') },
          { value: '30', label: t('range30') },
          { value: '90', label: t('range90') },
          { value: '365', label: t('range365') },
          { value: 'all', label: t('rangeAll') },
        ]}
      />

      <section className="card stats-row">
        <div className="stat">
          <span className="muted">{t('avgIntake')}</span>
          <strong className="num">
            {n(avg('kcal'))} <small>{t('kcal')}</small>
          </strong>
        </div>
        <div className="stat">
          <span className="muted">{t('avgProtein')}</span>
          <strong className="num">
            {n(avg('protein'))} <small>{t('g')}</small>
            {avgPerKg !== null && (
              <small className={meetsProteinMin(avgPerKg, targetsNow.proteinPerKg) ? 'per-kg met' : 'per-kg'}>
                {' · '}
                <bdi dir="ltr">×{n(avgPerKg, 1)}</bdi>
              </small>
            )}
          </strong>
        </div>
        <div className="stat">
          <span className="muted">{t('avgFiber')}</span>
          <strong className="num">
            {n(avg('fiber'))} <small>{t('g')}</small>
          </strong>
        </div>
        <div className="stat">
          <span className="muted">{t('daysLogged')}</span>
          <strong className="num">
            {logged.length}/{keys.length}
          </strong>
        </div>
        <div className="stat">
          <span className="muted">{t('streak')}</span>
          <strong className="num">
            {streak} <small>{t('days')}</small>
          </strong>
        </div>
      </section>

      <section className="card">
        <h2>{t('dailyCalories')}</h2>
        {logged.length ? <CaloriesChart data={calorieRows} /> : <p className="muted">{t('noData')}</p>}
      </section>

      <WeightCard from={from} />

      {tdeeRows.length > 1 && (
        <section className="card">
          <h2>{t('tdeeOverTime')}</h2>
          <TdeeChart data={tdeeRows} />
        </section>
      )}

      <section className="card">
        <h2>{t('dayLog')}</h2>
        {logged.length === 0 ? (
          <p className="muted">{t('noData')}</p>
        ) : (
          <ul className="day-list">
            {logged
              .toReversed()
              .slice(0, showAll ? undefined : 21)
              .map((k) => {
                const d = daily.get(k)!
                const balance = Math.round(d.kcal) - (tdeeByDay.get(k) ?? Math.round(targetsNow.tdee))
                return (
                  <li key={k}>
                    <Button className="entry" onPress={() => openDay(k)}>
                      <span className="entry-main">
                        <span className="entry-name">
                          {k.slice(0, 4) === today.slice(0, 4) ? formatLong(k, lang) : formatWithYear(k, lang)}
                        </span>
                        <span className="muted small">
                          {t('protein')} {n(d.protein)} · {t('fiber')} {n(d.fiber ?? 0)} · {t('carbs')} {n(d.carbs)} ·{' '}
                          {t('fat')} {n(d.fat)}
                        </span>
                      </span>
                      <span className="day-kcal">
                        <span className="num">{n(d.kcal)}</span>
                        <span className="muted small num">
                          {t(balance === 0 ? 'balance' : balance > 0 ? 'surplus' : 'deficit')} {n(Math.abs(balance))}
                        </span>
                      </span>
                    </Button>
                  </li>
                )
              })}
          </ul>
        )}
        {!showAll && logged.length > 21 && (
          <Button className="btn soft block" onPress={() => setShowAll(true)}>
            {t('showAll', { n: logged.length })}
          </Button>
        )}
      </section>

      <AskSheet
        open={asking}
        onClose={() => setAsking(false)}
        title={t('askTrendsTitle')}
        question={t('askTrendsQuestion')}
        data={() => rangeReport(useStore.getState(), from, today)}
      />
    </div>
  )
}

function Req({ label, have, need }: { label: string; have: number; need: number }) {
  const done = have >= need
  return (
    <Meter
      className={done ? 'req done' : 'req'}
      barClass="conf"
      label={label}
      value={Math.min(have, need)}
      max={need}
      valueText={`${Math.min(have, need)}/${need}`}
    >
      <div className="req-head">
        <span>{label}</span>
        <span className="num">
          <bdi>
            {Math.min(have, need)}/{need}
          </bdi>
          {done ? ' ✓' : ''}
        </span>
      </div>
    </Meter>
  )
}
