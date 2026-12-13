import { goalWeight } from '../types'
import { QuickActions } from '../components/QuickActions'
import { useMemo, useState } from 'react'
import { useStore } from '../store'
import { weightEntrySchema } from '../schema'
import { useT } from '../lib/i18n'
import { addDays, formatWithYear, todayKey } from '../lib/date'
import { weightTrend } from '../lib/tdee'
import { Form } from 'react-aria-components'
import { Icon } from '../components/ui'
import { NumberField } from '../components/Field'
import { useFormErrors } from '../lib/formErrors'
import { WeightChart } from '../components/Charts'
import { Button } from '../components/Button'
import { DateField } from '../components/DatePicker'
import { PageTitle } from '../components/PageTitle'

export default function WeightPage() {
  const { t, n, lang } = useT()
  const weights = useStore((s) => s.weights)
  const profile = useStore((s) => s.profile)
  const setWeight = useStore((s) => s.setWeight)
  const deleteWeight = useStore((s) => s.deleteWeight)
  const today = todayKey()
  const [date, setDate] = useState(today)
  const existing = weights.find((w) => w.date === date)
  const [kg, setKg] = useState<number | ''>(existing?.kg ?? '')
  const { errors, check } = useFormErrors()

  const trend = useMemo(() => weightTrend(weights), [weights])
  const last = trend[trend.length - 1]

  const changeSince = (days: number | null) => {
    if (!last) return null
    const from = days === null ? trend[0] : trend.toReversed().find((w) => w.date <= addDays(last.date, -days))
    return from && from !== last ? last.trend - from.trend : null
  }

  const fmtDelta = (d: number | null) => (d === null ? '—' : `${d > 0 ? '+' : d < 0 ? '−' : ''}${n(Math.abs(d), 1)}`)

  return (
    <div className="page">
      <div className="row">
        <PageTitle>{t('weightTitle')}</PageTitle>
        <QuickActions />
      </div>

      <Form
        className="card form"
        validationBehavior="aria"
        validationErrors={errors}
        onSubmit={(e) => {
          e.preventDefault()
          const row = weightEntrySchema.safeParse({ date, kg: kg === '' ? NaN : Math.round(kg * 10) / 10 })
          if (!check(e.currentTarget, row.success ? {} : { kg: t('errWeight') })) return
          if (row.success && row.data.date <= today) setWeight(row.data.date, row.data.kg)
        }}
      >
        <h2>{t('logWeight')}</h2>
        <div className="grid2">
          <DateField
            label={t('date')}
            value={date}
            max={today}
            onChange={(d) => {
              setDate(d)
              setKg(weights.find((w) => w.date === d)?.kg ?? '')
            }}
          />
          <NumberField
            label={t('weightTitle')}
            name="kg"
            value={kg}
            onChange={setKg}
            step="0.1"
            suffix={t('kg')}
            placeholder={last ? n(last.kg, 1) : ''}
          />
        </div>
        <Button className="btn primary block" type="submit">
          {t('save')}
        </Button>
      </Form>

      {last ? (
        <>
          <section className="card stats-row">
            <div className="stat">
              <span className="muted">{t('trend')}</span>
              <strong className="num">
                {n(last.trend, 1)} <small>{t('kg')}</small>
              </strong>
            </div>
            <div className="stat">
              <span className="muted">{t('change7')}</span>
              <strong className="num">
                <bdi dir="ltr">{fmtDelta(changeSince(7))}</bdi>
              </strong>
            </div>
            <div className="stat">
              <span className="muted">{t('change30')}</span>
              <strong className="num">
                <bdi dir="ltr">{fmtDelta(changeSince(30))}</bdi>
              </strong>
            </div>
            <div className="stat">
              <span className="muted">{t('changeAll')}</span>
              <strong className="num">
                <bdi dir="ltr">{fmtDelta(changeSince(null))}</bdi>
              </strong>
            </div>
          </section>
          {trend.length > 1 && (
            <section className="card">
              <WeightChart data={trend} goal={goalWeight(profile)} />
            </section>
          )}
          <section className="card">
            <h2>{t('history')}</h2>
            <ul className="weight-list">
              {trend.toReversed().map((w) => (
                <li key={w.date}>
                  <span>{formatWithYear(w.date, lang)}</span>
                  <span className="num">
                    {n(w.kg, 1)} {t('kg')}
                  </span>
                  <span className="muted num small">
                    {t('trend')} {n(w.trend, 1)}
                  </span>
                  <Button
                    className="icon-btn small"
                    onPress={() => deleteWeight(w.date)}
                    aria-label={t('deleteWeighIn', { d: formatWithYear(w.date, lang) })}
                  >
                    <Icon name="trash" size={16} />
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        </>
      ) : (
        <p className="card muted">{t('noWeights')}</p>
      )}
    </div>
  )
}
