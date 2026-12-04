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
import { formatShort, fromKey, toKey } from '../lib/date'
import { useT } from '../lib/i18n'

const axis = { fontSize: 11, fill: 'var(--muted)' }
const tooltipStyle = {
  contentStyle: { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, fontSize: 13 },
  labelStyle: { color: 'var(--muted)' },
}

const ts = (k: string) => fromKey(k).getTime()

/** Weigh-ins as dots plus the smoothed trend line. Rendered LTR so time flows left → right in both languages. */
export function WeightChart({ data, goal }: { data: { date: string; kg: number; trend: number }[]; goal?: number }) {
  const { t, lang, n } = useT()
  const rows = data.map((d) => ({ x: ts(d.date), kg: d.kg, trend: Math.round(d.trend * 10) / 10 }))
  const vals = data.flatMap((d) => [d.kg, d.trend]).concat(goal ? [goal] : [])
  const min = Math.floor(Math.min(...vals) - 1)
  const max = Math.ceil(Math.max(...vals) + 1)
  return (
    <div className="chart" dir="ltr">
      <ResponsiveContainer width="100%" height={240}>
        <ComposedChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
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
            {...tooltipStyle}
            labelFormatter={(v) => formatShort(toKey(new Date(Number(v))), lang)}
            formatter={(v, name) => [`${n(Number(v), 1)} ${t('kg')}`, name === 'trend' ? t('trend') : t('weightTitle')]}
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
    </div>
  )
}

/** Daily calories as bars with the target as a line. */
export function CaloriesChart({ data }: { data: { date: string; kcal: number; target: number }[] }) {
  const { t, lang, n } = useT()
  return (
    <div className="chart" dir="ltr">
      <ResponsiveContainer width="100%" height={220}>
        <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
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
            {...tooltipStyle}
            cursor={{ fill: 'var(--track)' }}
            labelFormatter={(k) => (typeof k === 'string' ? formatShort(k, lang) : k)}
            formatter={(v, name) => [`${n(Number(v))} ${t('kcal')}`, name === 'target' ? t('target') : t('eaten')]}
          />
          <Bar dataKey="kcal" fill="var(--accent)" radius={[6, 6, 6, 6]} maxBarSize={28} isAnimationActive={false} />
          <Line
            dataKey="target"
            type="stepAfter"
            stroke="var(--muted)"
            strokeDasharray="4 4"
            strokeWidth={1.5}
            dot={false}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}

export function TdeeChart({ data }: { data: { date: string; tdee: number; intake: number }[] }) {
  const { t, lang, n } = useT()
  return (
    <div className="chart" dir="ltr">
      <ResponsiveContainer width="100%" height={200}>
        <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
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
            {...tooltipStyle}
            labelFormatter={(k) => (typeof k === 'string' ? formatShort(k, lang) : k)}
            formatter={(v, name) => [`${n(Number(v))} ${t('kcal')}`, name === 'tdee' ? t('tdee') : t('avgIntake')]}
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
    </div>
  )
}
