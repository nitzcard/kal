import { ToggleButton, ToggleButtonGroup } from 'react-aria-components'
import { firstKey } from '../lib/selection'
import { ripple } from './ripple'
import s from './Chips.module.css'

/**
 * A row of single-choice chips (radio group). `value` may match none of the
 * options (e.g. a custom amount typed elsewhere); tapping the selected chip
 * again keeps it selected.
 */
export function Chips<T extends string>({
  label,
  value,
  options,
  onChange,
  layout = 'wrap',
}: {
  label: string
  value: T | null
  options: { value: T; label: string }[]
  onChange: (v: T) => void
  /** `grid`: equal cells, 2×2 on phones and one row when there's room. */
  layout?: 'wrap' | 'grid'
}) {
  return (
    <ToggleButtonGroup
      aria-label={label}
      className={layout === 'grid' ? `${s.chips} ${s.grid}` : s.chips}
      selectionMode="single"
      selectedKeys={value === null ? [] : [value]}
      onSelectionChange={(keys) => {
        const picked = options.find((o) => o.value === firstKey(keys))
        if (picked) onChange(picked.value)
      }}
    >
      {options.map((o) => (
        <ToggleButton key={o.value} id={o.value} className={s.chip} onPressStart={ripple}>
          {o.label}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  )
}
