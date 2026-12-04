import { Button, Label, ListBox, ListBoxItem, Popover, Select as AriaSelect, SelectValue } from 'react-aria-components'
import { Icon } from './ui'
import { ripple } from './ripple'
import s from './Select.module.css'

/** Pick one of a list: React Aria's Select (button + listbox), the same in every browser and in both directions. */
export function Select<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: readonly { value: T; label: string }[]
  onChange: (v: T) => void
}) {
  return (
    <AriaSelect
      className="field"
      value={value}
      onChange={(key) => {
        const picked = options.find((o) => o.value === key)
        if (picked) onChange(picked.value)
      }}
    >
      <Label>{label}</Label>
      <Button className={s.trigger} onPressStart={ripple}>
        <SelectValue className={s.value} />
        <Icon name="down" size={16} />
      </Button>
      <Popover className={`${s.popover} pop-bottom`}>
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
