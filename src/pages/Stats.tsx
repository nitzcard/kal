import { goalWeight } from '../types'
import { useMemo, useState } from 'react'
import { useStore } from '../store'
import { useT } from '../lib/i18n'
import { addDays, chartStart, formatLong, rangeKeys, todayKey } from '../lib/date'
import {
  ADAPTIVE_MIN_LOGGED_DAYS,
  ADAPTIVE_MIN_SPAN,
  ADAPTIVE_WINDOW,
  ADAPTIVE_MIN_WEIGH_INS,
  adaptiveTdee,
  computeTargets,
  totalsByDay,
  weightTrend,
} from '../lib/tdee'
import { Segmented } from '../components/Segmented'
import { Switch } from '../components/Switch'
import { Button } from '../components/Button'
import { Disclosure } from '../components/Disclosure'
import { Meter } from '../components/Meter'
import { PageTitle } from '../components/PageTitle'
import { CaloriesChart, TdeeChart, WeightChart } from '../components/Charts'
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
    const keys = [...daily.keys(), ...weights.map((w) => w.date)].toSorted()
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
        target: computeTargets(profile, entries, weights, k, daily).kcal,
      })),
    [chartKeys, daily, profile, entries, weights],
  )

  const targetByDay = useMemo(() => new Map(calorieRows.map((r) => [r.date, r.target])), [calorieRows])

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

  const trend = useMemo(() => weightTrend(weights).filter((w) => w.date >= from), [weights, from])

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
  const windowStart = addDays(today, -(ADAPTIVE_WINDOW - 1))
  const recentLogged = [...daily.entries()].filter(([k, v]) => k >= windowStart && v.kcal > 0).length
  // Mirrors adaptiveTdee: weigh-ins from the first week of tracking don't count.
  const firstWeigh = weights.map((w) => w.date).toSorted()[0]
  const countFrom = firstWeigh && addDays(firstWeigh, 7) > windowStart ? addDays(firstWeigh, 7) : windowStart
  const recentWeighIns = weights.filter((w) => w.date >= countFrom).length

  return (
    <div className="page">
      <div className="row">
        <PageTitle>{t('statsTitle')}</PageTitle>
        <Button className="btn soft small ask-star" onPress={() => setAsking(true)}>
          <Icon name="sparkles" filled size={16} />
          {t('askTrends')}
        </Button>
      </div>

      <section className="card tdee-card">
        <div className="tdee-main">
          <h2 className="muted plain">{t('realTdee')}</h2>
          {a ? (
            <>
              <strong className="huge num">{n(a.tdee)}</strong>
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
            </>
          ) : (
            <div className="collecting">
              <strong>{t('collecting')}</strong>
              <Req label={t('reqDays')} have={recentLogged} need={ADAPTIVE_MIN_LOGGED_DAYS} />
              <Req label={t('reqWeighIns')} have={recentWeighIns} need={ADAPTIVE_MIN_WEIGH_INS} />
            </div>
          )}
        </div>
        <div className="tdee-side">
          {a && (
            <>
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
          )}
          {targetsNow.formula !== undefined && (
            <div className="kv">
              <span className="muted">{t('formulaTdee')}</span>
              <span className="num">{n(targetsNow.formula)}</span>
            </div>
          )}
          <div className="kv">
            <span className="muted">{t('usedTdee')}</span>
            <span className="num">{n(targetsNow.tdee)}</span>
          </div>
          <div className="kv">
            <span className="muted">{t('target')}</span>
            <strong className="num">{n(targetsNow.kcal)}</strong>
          </div>
        </div>
        {profile && (
          <Switch
            checked={profile.tdeeMode === 'measured'}
            disabled={!a}
            onChange={(v) => setProfile({ ...profile, tdeeMode: v ? 'measured' : 'formula' })}
          >
            <strong>{t('useMeasured')}</strong>
            <span className="muted small">
              {profile.tdeeMode === 'measured' && !a ? t('measuredFallback') : t('useMeasuredHint')}
            </span>
          </Switch>
        )}
        <Disclosure title={t('howCalculated')}>
          <p className="muted small">
            {t('tdeeExplain', {
              window: ADAPTIVE_WINDOW,
              minDays: ADAPTIVE_MIN_LOGGED_DAYS,
              minW: ADAPTIVE_MIN_WEIGH_INS,
              span: ADAPTIVE_MIN_SPAN,
            })}
            {a && a.skippedDays > 0 && <> {t('skippedDays', { n: a.skippedDays })}</>}
          </p>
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

      {trend.length > 1 && (
        <section className="card">
          <h2>{t('weightOverTime')}</h2>
          <WeightChart data={trend} goal={goalWeight(profile)} />
        </section>
      )}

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
                const target = targetByDay.get(k) ?? targetsNow.kcal
                const diff = d.kcal - target
                return (
                  <li key={k}>
                    <Button className="entry" onPress={() => openDay(k)}>
                      <span className="entry-main">
                        <span className="entry-name">{formatLong(k, lang)}</span>
                        <span className="muted small">
                          {t('protein')} {n(d.protein)} · {t('fiber')} {n(d.fiber ?? 0)} · {t('carbs')} {n(d.carbs)} ·{' '}
                          {t('fat')} {n(d.fat)}
                        </span>
                      </span>
                      <span className="day-kcal">
                        <span className="num">{n(d.kcal)}</span>
                        <span className={`num small ${diff > 0 ? 'pos' : 'neg'}`} dir="ltr">
                          {diff > 0 ? '+' : '−'}
                          {n(Math.abs(diff))}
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
      className="req"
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
