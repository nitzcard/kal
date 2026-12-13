import type { ReactNode } from 'react'
import { Checkbox as AriaCheckbox } from 'react-aria-components'
import s from './Checkbox.module.css'

/** A checkbox: bare and named by `label` for screen readers, or with `children` as its visible, pressable label. */
export function Checkbox({
  label,
  checked,
  onChange,
  children,
}: {
  label?: string
  checked: boolean
  onChange: (v: boolean) => void
  children?: ReactNode
}) {
  return (
    <AriaCheckbox
      aria-label={children ? undefined : label}
      isSelected={checked}
      onChange={onChange}
      className={children ? `${s.root} ${s.labelled}` : s.root}
    >
      <span className={s.box} aria-hidden="true">
        ✓
      </span>
      {children}
    </AriaCheckbox>
  )
}
