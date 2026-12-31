import type { ReactNode } from 'react'
import { useT } from '../lib/i18n'
import { Meter } from './Meter'

export type IconName =
  | 'pencil'
  | 'login'
  | 'logout'
  | 'userPlus'
  | 'minus'
  | 'diary'
  | 'scale'
  | 'chart'
  | 'gear'
  | 'plus'
  | 'prev'
  | 'next'
  | 'trash'
  | 'reset'
  | 'camera'
  | 'close'
  | 'spark'
  | 'sparkles'
  | 'plug'
  | 'search'
  | 'down'
  | 'bookmark'
  | 'info'
  | 'book'
  | 'share'
  | 'check'
  | 'copy'
  | 'barcode'
  | 'calendar'
  | 'sun'
  | 'moon'
  | 'feedback'

const PATHS: Record<IconName, ReactNode> = {
  diary: <path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3V4Zm0 13a3 3 0 0 1 3-3h11M9 8h6" />,
  scale: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="4" />
      <path d="M8 9a5.5 5.5 0 0 1 8 0l-2.5 2.5M12 11.5 13.5 10" />
    </>
  ),
  chart: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  gear: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  prev: <path d="m15 18-6-6 6-6" />,
  next: <path d="m9 18 6-6-6-6" />,
  down: <path d="m6 9 6 6 6-6" />,
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8h.01" />
    </>
  ),
  book: <path d="M12 6.5C10 5 7 4.5 3 5v13c4-.5 7 0 9 1.5 2-1.5 5-2 9-1.5V5c-4-.5-7 0-9 1.5Zm0 0v13" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  barcode: <path d="M4 7V4h3M17 4h3v3M20 17v3h-3M7 20H4v-3M8 8v8M11 8v8M14 8v8M17 8v8" />,
  calendar: <path d="M4 6h16v14H4V6Zm0 5h16M8 3v4M16 3v4" />,
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </>
  ),
  moon: <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />,
  feedback: <path d="M4 5h16v11H9l-5 4V5Zm4 4.5h8M8 12.5h5" />,
  copy: <path d="M9 9h11v11H9V9Zm-4 6H4V4h11v1" />,
  share: <path d="M12 15V4m0 0L8 8m4-4 4 4M5 13v6h14v-6" />,
  bookmark: <path d="M6 4h12v17l-6-4-6 4Z" />,
  trash: <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />,
  reset: <path d="M3 4v6h6M3 10l3-3a8 8 0 1 1-1.5 9" />,
  camera: (
    <>
      <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
      <circle cx="12" cy="13" r="3.5" />
    </>
  ),
  pencil: <path d="M4 20h4L19 9l-4-4L4 16Zm9-13 4 4" />,
  minus: <path d="M5 12h14" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  userPlus: <path d="M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 9c0-3.5 3-6 7-6s7 2.5 7 6M19 8v6M16 11h6" />,
  login: <path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M9 16l4-4-4-4m4 4H3" />,
  logout: <path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M16 16l4-4-4-4m4 4H9" />,
  spark: (
    <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z" />
  ),
  // The common "AI" sparkles: one large four-pointed star with curved sides and two small ones.
  sparkles: (
    <path d="M10 3c.6 4.6 2.4 6.4 7 7-4.6.6-6.4 2.4-7 7-.6-4.6-2.4-6.4-7-7 4.6-.6 6.4-2.4 7-7ZM18.5 2c.25 1.6.9 2.25 2.5 2.5-1.6.25-2.25.9-2.5 2.5-.25-1.6-.9-2.25-2.5-2.5 1.6-.25 2.25-.9 2.5-2.5ZM18 14c.3 1.9 1.1 2.7 3 3-1.9.3-2.7 1.1-3 3-.3-1.9-1.1-2.7-3-3 1.9-.3 2.7-1.1 3-3Z" />
  ),
  // A plug: the AI connected to the app (MCP).
  plug: <path d="M9 2v5M15 2v5M6 7h12v3a6 6 0 0 1-12 0V7ZM12 16v6" />,
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-4-4" />
    </>
  ),
}

/** Direction-aware icons (chevrons) flip in RTL via the .flip-rtl class. */
export function Icon({ name, size = 22, filled }: { name: IconName; size?: number; filled?: boolean }) {
  return (
    <svg
      className={['prev', 'next', 'login', 'logout'].includes(name) ? 'icon flip-rtl' : 'icon'}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  )
}

export function Ring({
  value,
  max,
  size = 176,
  children,
}: {
  value: number
  max: number
  size?: number
  children?: ReactNode
}) {
  const stroke = 16
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  // Always the accent colour: going past max is not shown as a warning (no red, no "over").
  const pct = max > 0 ? Math.min(value / max, 1) : 0
  return (
    <div className="ring" style={{ '--ring': `${size}px` }}>
      <svg width="100%" height="100%" viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--track)" strokeWidth={stroke} />
        {/* A round cap draws a dot even for an empty arc. */}
        {pct > 0 && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="var(--accent)"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${pct * c} ${c}`}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
            style={{ transition: 'stroke-dasharray .6s cubic-bezier(.2,.8,.2,1)' }}
          />
        )}
      </svg>
      <div className="ring-label">{children}</div>
    </div>
  )
}

export function MacroBar({
  label,
  value,
  target,
  color,
  perKg,
}: {
  label: string
  value: number
  target: number
  color: string
  /** Protein only: g per kg of body weight, and whether it meets the minimum (src/lib/protein.ts). */
  perKg?: { value: number; met: boolean }
}) {
  const { t, n } = useT()
  const grams = target ? `${n(value)}/${n(target)}` : n(value)
  return (
    <Meter
      className="macro"
      label={label}
      value={target ? value : 0}
      max={target || 1}
      valueText={`${grams} ${t('g')}${perKg ? ` · ${n(perKg.value, 1)} ${t('gPerKg')}` : ''}`}
      color={color}
    >
      <div className="macro-head">
        <span>{target ? label : t('protein')}</span>
        <span className="muted num">
          <bdi>{grams}</bdi> {t('g')}
          {perKg && (
            <>
              {' · '}
              <bdi dir="ltr" className={perKg.met ? 'per-kg met' : 'per-kg'}>
                ×{n(perKg.value, 1)}
              </bdi>
            </>
          )}
        </span>
      </div>
    </Meter>
  )
}

/** Protein, carbs, fat and fiber on one line, each as emoji and grams. */
export function MacroLines({ m }: { m: { protein: number; carbs: number; fat: number; fiber?: number } }) {
  const { t, n } = useT()
  const rows = [
    ['💪', 'protein', m.protein],
    ['🌾', 'carbs', m.carbs],
    ['🥑', 'fat', m.fat],
    // Fiber the source doesn't list reads "?" instead of a misleading 0.
    ['🌿', 'fiber', m.fiber],
  ] as const
  return (
    <span className="macro-lines muted small">
      {rows.map(([emoji, key, v]) => (
        <span key={key}>
          <span aria-hidden="true">{emoji}</span>
          <span className="sr-only">{t(key)}</span> <bdi>{v === undefined ? '?' : n(v)}</bdi>
        </span>
      ))}
    </span>
  )
}
