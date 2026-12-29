import { Button, Label, ListBox, ListBoxItem, Popover, Select as AriaSelect, SelectValue } from 'react-aria-components'
import { useState } from 'react'
import { useBackClose } from '../lib/backClose'
import { Icon } from './ui'
import { ripple } from './ripple'
import s from './Select.module.css'

/** Pick one of a list: React Aria's Select (button + listbox), the same in every browser and in both directions. */
export function Select<T extends string>({
  label,
  value,
  options,
  onChange,
  hideLabel = false,
}: {
  label: string
  value: T
  options: readonly { value: T; label: string }[]
  onChange: (v: T) => void
  hideLabel?: boolean
}) {
  const [open, setOpen] = useState(false)
  useBackClose(open, () => setOpen(false))
  return (
    <AriaSelect
      className="field"
      isOpen={open}
      onOpenChange={setOpen}
      value={value}
      onChange={(key) => {
        const picked = options.find((o) => o.value === key)
        if (picked) onChange(picked.value)
      }}
    >
      <Label className={hideLabel ? 'sr-only' : undefined}>{label}</Label>
      <Button className={s.trigger} onPressStart={ripple}>
        <SelectValue className={s.value} />
        <Icon name="down" size={16} />
      </Button>
      <Popover className={s.popover}>
        <ListBox className={s.list}>
          {options.map((o) => (
            <ListBoxItem key={o.value} id={o.value} textValue={o.label} className={s.option} onPressStart={ripple}>
              {o.label}
            </ListBoxItem>
          ))}
        </ListBox>
      </Popover>
    </AriaSelect>
  )
}
