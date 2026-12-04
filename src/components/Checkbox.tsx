import { Checkbox as AriaCheckbox } from 'react-aria-components'
import s from './Checkbox.module.css'

/** A bare checkbox, named by `label` for screen readers. */
export function Checkbox({
  label,
  checked,
  onChange,
}: {
  label: string
  checked: boolean
  onChange: (v: boolean) => void
}) {
  return (
    <AriaCheckbox aria-label={label} isSelected={checked} onChange={onChange} className={s.root}>
      <span className={s.box} aria-hidden="true">
        ✓
      </span>
    </AriaCheckbox>
  )
}
