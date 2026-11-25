import type { ReactNode } from 'react'
import { Switch as AriaSwitch } from 'react-aria-components'
import s from './Switch.module.css'

/** On/off switch; the whole row (track + text) is the label and the tap target. */
export function Switch({
  checked,
  onChange,
  disabled,
  children,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  disabled?: boolean
  children: ReactNode
}) {
  return (
    <AriaSwitch isSelected={checked} onChange={onChange} isDisabled={disabled} className={s.row}>
      <span className={s.track}>
        <span className={s.thumb} />
      </span>
      <span className={s.text}>{children}</span>
    </AriaSwitch>
  )
}
