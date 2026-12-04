import type { ReactNode } from 'react'
import { Meter as AriaMeter } from 'react-aria-components'

/** A filled bar that screen readers announce with `label` and `valueText`. */
export function Meter({
  label,
  value,
  max = 100,
  valueText,
  color = 'var(--accent)',
  className,
  barClass = 'bar',
  children,
}: {
  label: string
  value: number
  max?: number
  valueText: string
  color?: string
  className?: string
  barClass?: string
  /** Visible text above the bar. */
  children?: ReactNode
}) {
  return (
    <AriaMeter aria-label={label} value={value} maxValue={max} valueLabel={valueText} className={className}>
      {({ percentage }) => (
        <>
          {children}
          <div className={barClass}>
            <div style={{ width: `${percentage}%`, background: color }} />
          </div>
        </>
      )}
    </AriaMeter>
  )
}
