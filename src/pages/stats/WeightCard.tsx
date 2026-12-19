import { useMemo } from 'react'
import { goalWeight } from '../../types'
import { useStore } from '../../store'
import { useT } from '../../lib/i18n'
import { addDays, formatWithYear } from '../../lib/date'
import { weightTrend } from '../../lib/tdee'
import { toast } from '../../lib/toast'
import { WeightChart } from '../../components/Charts'
import { Disclosure } from '../../components/Disclosure'
import { Button } from '../../components/Button'
import { Icon } from '../../components/ui'

/**
 * Weight on Progress: the trend and its 7 / 30 / all-time change in one row, the chart for the range picked above,
 * and every weigh-in (folded) with a delete button. Weigh-ins are typed in the diary, one per day.
 */
export function WeightCard({ from }: { from: string }) {
  const { t, n, lang } = useT()
  const weights = useStore((s) => s.weights)
  const profile = useStore((s) => s.profile)
  const trend = useMemo(() => weightTrend(weights), [weights])
  const inRange = useMemo(() => trend.filter((w) => w.date >= from), [trend, from])
  const last = trend.at(-1)

  const changeSince = (days: number | null) => {
    if (!last) return null
    const start = days === null ? trend[0] : trend.findLast((w) => w.date <= addDays(last.date, -days))
    return start && start !== last ? last.trend - start.trend : null
  }
  const fmtDelta = (d: number | null) => (d === null ? '—' : `${d > 0 ? '+' : d < 0 ? '−' : ''}${n(Math.abs(d), 1)}`)

  const remove = (date: string, kg: number) => {
    const { deleteWeight, setWeight } = useStore.getState()
    deleteWeight(date)
    toast(t('weighInDeleted'), { label: t('undo'), run: () => setWeight(date, kg) })
  }

  return (
    <section className="card weight-card">
      <h2>{t('weightOverTime')}</h2>
      {!last ? (
        <p className="muted">{t('noWeights')}</p>
      ) : (
        <>
          <div className="stats-row weight-stats">
            <div className="stat">
              <span className="muted">{t('trend')}</span>
              <strong className="num">
                {n(last.trend, 1)} <small>{t('kg')}</small>
              </strong>
            </div>
            {(
              [
                ['change7', 7],
                ['change30', 30],
                ['changeAll', null],
              ] as const
            ).map(([label, days]) => (
              <div key={label} className="stat">
                <span className="muted">{t(label)}</span>
                <strong className="num">
                  <bdi dir="ltr">{fmtDelta(changeSince(days))}</bdi>
                </strong>
              </div>
            ))}
          </div>
          {inRange.length > 1 && <WeightChart data={inRange} goal={goalWeight(profile)} />}
          <Disclosure title={`${t('history')} (${trend.length})`}>
            <ul className="weight-list">
              {trend.toReversed().map((w) => (
                <li key={w.date}>
                  <span>{formatWithYear(w.date, lang)}</span>
                  <span className="num">
                    {n(w.kg, 2, 1)} {t('kg')}
                  </span>
                  <span className="muted num small">
                    {t('trend')} {n(w.trend, 1)}
                  </span>
                  <Button
                    className="icon-btn small"
                    onPress={() => remove(w.date, w.kg)}
                    aria-label={t('deleteWeighIn', { d: formatWithYear(w.date, lang) })}
                  >
                    <Icon name="trash" size={16} />
                  </Button>
                </li>
              ))}
            </ul>
          </Disclosure>
        </>
      )}
    </section>
  )
}
