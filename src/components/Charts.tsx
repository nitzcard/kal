import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { ReactNode } from 'react'
import { formatShort, formatWeekdayShort, formatWithYear, fromKey, toKey } from '../lib/date'
import { useT } from '../lib/i18n'
import { Disclosure } from './Disclosure'

const axis = { fontSize: 11, fill: 'var(--muted)' }
/** The tooltip reads in the app's direction. */
const tooltipStyle = (lang: string) => ({
  contentStyle: {
    background: 'var(--surface)',
    border: '1px solid var(--border)',
    borderRadius: 10,
    fontSize: 13,
    direction: lang === 'he' ? ('rtl' as const) : ('ltr' as const),
  },
  labelStyle: { color: 'var(--muted)' },
})

/** The Latin "TDEE" would join the number after it into one left-to-right run in Hebrew; a right-to-left mark stops that. */
const tdeeName = (lang: string, label: string) => (lang === 'he' ? `${label}\u200F` : label)

const ts = (k: string) => fromKey(k).getTime()

interface Series {
  label: string
  /** How the series is drawn, for the legend. */
  mark: 'line' | 'dash' | 'dot' | 'bar'
  color: string
}

/**
 * A chart with a visible legend and the same numbers as a table. The drawing itself is hidden from screen readers
 * (its tooltips need a pointer), so the table is its text equivalent.
 */
function ChartFigure({
  label,
  series,
  columns,
  rows,
  children,
}: {
  label: string
  series: Series[]
  columns: string[]
  rows: () => string[][]
  children: ReactNode
}) {
  const { t } = useT()
  return (
    <figure className="chart-figure" aria-label={label}>
      <ul className="legend">
        {series.map((s) => (
          <li key={s.label}>
            <span className={`mark ${s.mark}`} style={{ color: s.color }} aria-hidden="true" />
            {s.label}
          </li>
        ))}
      </ul>
      <div className="chart" dir="ltr" aria-hidden="true">
        {children}
      </div>
      <Disclosure title={t('showTable')}>
        {/* Focusable so keyboard users can scroll it. */}
        <div className="table-scroll" tabIndex={0} role="group" aria-label={label}>
          <table>
            <thead>
              <tr>
                {columns.map((c) => (
                  <th key={c} scope="col">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows().map(([first, ...rest]) => (
                <tr key={first}>
                  <th scope="row">{first}</th>
                  {rest.map((cell, i) => (
                    <td key={columns[i + 1]}>{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Disclosure>
    </figure>
  )
}

/** Weigh-ins as dots plus the smoothed trend line. Rendered LTR so time flows left → right in both languages. */
export function WeightChart({ data, goal }: { data: { date: string; kg: number; trend: number }[]; goal?: number }) {
  const { t, lang, n } = useT()
  const rows = data.map((d) => ({ x: ts(d.date), kg: d.kg, trend: Math.round(d.trend * 10) / 10 }))
  const vals = data.flatMap((d) => [d.kg, d.trend]).concat(goal ? [goal] : [])
  const min = Math.floor(Math.min(...vals) - 1)
  const max = Math.ceil(Math.max(...vals) + 1)
  return (
    <ChartFigure
      label={t('weightOverTime')}
      series={[
        { label: t('weightTitle'), mark: 'dot', color: 'var(--muted)' },
        { label: t('trend'), mark: 'line', color: 'var(--accent)' },
        ...(goal ? [{ label: `${t('goalWeight')} ${n(goal, 1)}`, mark: 'dash' as const, color: 'var(--muted)' }] : []),
      ]}
      columns={[t('date'), `${t('weightTitle')} (${t('kg')})`, `${t('trend')} (${t('kg')})`]}
      rows={() => data.toReversed().map((d) => [formatWithYear(d.date, lang), n(d.kg, 2, 1), n(d.trend, 1)])}
    >
      <ResponsiveContainer width="100%" height={240}>
        <ComposedChart data={rows} accessibilityLayer={false} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--border)" vertical={false} />
          <XAxis
            dataKey="x"
            type="number"
            scale="time"
            domain={['dataMin', 'dataMax']}
            tickFormatter={(v) => formatShort(toKey(new Date(v)), lang)}
            tick={axis}
            tickLine={false}
            axisLine={false}
            minTickGap={24}
          />
          <YAxis domain={[min, max]} tick={axis} tickLine={false} axisLine={false} width={48} />
          <Tooltip
            {...tooltipStyle(lang)}
            labelFormatter={(v) => formatWeekdayShort(toKey(new Date(Number(v))), lang)}
            formatter={(v, name) => [
              `${n(Number(v), name === 'trend' ? 1 : 2, 1)} ${t('kg')}`,
              name === 'trend' ? t('trend') : t('weightTitle'),
            ]}
          />
          {goal && <ReferenceLine y={goal} stroke="var(--muted)" strokeDasharray="4 4" />}
          <Line
            dataKey="kg"
            stroke="none"
            dot={{ r: 3, fill: 'var(--muted)', strokeWidth: 0 }}
            activeDot={{ r: 5 }}
            isAnimationActive={false}
          />
          <Line dataKey="trend" stroke="var(--accent)" strokeWidth={2.5} dot={false} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </ChartFigure>
  )
}

/** Daily calories as bars with TDEE as a neutral dashed line (there is no calorie target). */
export function CaloriesChart({ data }: { data: { date: string; kcal: number; tdee: number }[] }) {
  const { t, lang, n } = useT()
  return (
    <ChartFigure
      label={t('dailyCalories')}
      series={[
        { label: t('eaten'), mark: 'bar', color: 'var(--accent)' },
        { label: t('tdee'), mark: 'dash', color: 'var(--muted)' },
      ]}
      columns={[t('date'), `${t('eaten')} (${t('kcal')})`, `${t('tdee')} (${t('kcal')})`]}
      rows={() => data.toReversed().map((d) => [formatWithYear(d.date, lang), n(d.kcal), n(d.tdee)])}
    >
      <ResponsiveContainer width="100%" height={220}>
        <ComposedChart data={data} accessibilityLayer={false} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--border)" vertical={false} />
          <XAxis
            dataKey="date"
            tickFormatter={(k) => formatShort(k, lang)}
            tick={axis}
            tickLine={false}
            axisLine={false}
            minTickGap={20}
          />
          <YAxis tick={axis} tickLine={false} axisLine={false} width={48} />
          <Tooltip
            {...tooltipStyle(lang)}
            cursor={{ fill: 'var(--track)' }}
            labelFormatter={(k) => (typeof k === 'string' ? formatWeekdayShort(k, lang) : k)}
            formatter={(v, name) => [
              `${n(Number(v))} ${t('kcal')}`,
              name === 'tdee' ? tdeeName(lang, t('tdee')) : t('eaten'),
            ]}
          />
          <Bar dataKey="kcal" fill="var(--accent)" radius={[6, 6, 6, 6]} maxBarSize={28} isAnimationActive={false} />
          <Line
            dataKey="tdee"
            type="stepAfter"
            stroke="var(--muted)"
            strokeDasharray="4 4"
            strokeWidth={1.5}
            dot={false}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </ChartFigure>
  )
}

export function TdeeChart({ data }: { data: { date: string; tdee: number; intake: number }[] }) {
  const { t, lang, n } = useT()
  return (
    <ChartFigure
      label={t('tdeeOverTime')}
      series={[
        { label: t('tdee'), mark: 'line', color: 'var(--accent)' },
        { label: t('avgIntake'), mark: 'dash', color: 'var(--muted)' },
      ]}
      columns={[t('date'), `${t('tdee')} (${t('kcal')})`, `${t('avgIntake')} (${t('kcal')})`]}
      rows={() => data.toReversed().map((d) => [formatWithYear(d.date, lang), n(d.tdee), n(d.intake)])}
    >
      <ResponsiveContainer width="100%" height={200}>
        <ComposedChart data={data} accessibilityLayer={false} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--border)" vertical={false} />
          <XAxis
            dataKey="date"
            tickFormatter={(k) => formatShort(k, lang)}
            tick={axis}
            tickLine={false}
            axisLine={false}
            minTickGap={24}
          />
          <YAxis domain={['auto', 'auto']} tick={axis} tickLine={false} axisLine={false} width={48} />
          <Tooltip
            {...tooltipStyle(lang)}
            labelFormatter={(k) => (typeof k === 'string' ? formatWeekdayShort(k, lang) : k)}
            formatter={(v, name) => [
              `${n(Number(v))} ${t('kcal')}`,
              name === 'tdee' ? tdeeName(lang, t('tdee')) : t('avgIntake'),
            ]}
          />
          <Line
            dataKey="intake"
            stroke="var(--muted)"
            strokeDasharray="4 4"
            strokeWidth={1.5}
            dot={false}
            isAnimationActive={false}
          />
          <Line dataKey="tdee" stroke="var(--accent)" strokeWidth={2.5} dot={false} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </ChartFigure>
  )
}
