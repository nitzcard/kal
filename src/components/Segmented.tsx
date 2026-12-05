import { useId, useState, type ReactNode } from 'react'
import { Tab, TabList, TabPanel, Tabs, ToggleButton, ToggleButtonGroup } from 'react-aria-components'
import { firstKey } from '../lib/selection'
import { ripple } from './ripple'
import { Icon, type IconName } from './ui'
import s from './Segmented.module.css'

interface Option<T extends string> {
  value: T
  label: string
}

/**
 * Pill-shaped single choice (a radio group: arrow keys move, RTL-aware).
 * With `showLabel` it renders its own visible label as a form field.
 */
export function Segmented<T extends string>({
  label,
  showLabel = false,
  value,
  options,
  onChange,
}: {
  label: string
  showLabel?: boolean
  value: T
  options: Option<T>[]
  onChange: (v: T) => void
}) {
  const labelId = useId()
  const group = (
    <ToggleButtonGroup
      className={s.segmented}
      selectionMode="single"
      disallowEmptySelection
      selectedKeys={[value]}
      onSelectionChange={(keys) => {
        const picked = options.find((o) => o.value === firstKey(keys))
        if (picked) onChange(picked.value)
      }}
      {...(showLabel ? { 'aria-labelledby': labelId } : { 'aria-label': label })}
    >
      {options.map((o) => (
        <ToggleButton key={o.value} id={o.value} className={s.item} onPressStart={ripple}>
          {o.label}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  )
  if (!showLabel) return group
  return (
    <div className="field">
      <span id={labelId}>{label}</span>
      {group}
    </div>
  )
}

/**
 * The same look as <Segmented>, but switching panels: real tabs with tabpanels.
 * A panel stays mounted once opened, so switching tabs keeps what was typed in it.
 */
export function SegmentedTabs<T extends string>({
  label,
  value,
  onChange,
  tabs,
}: {
  label: string
  value: T
  onChange: (v: T) => void
  tabs: (Option<T> & { content: ReactNode; icon?: IconName })[]
}) {
  const [opened, setOpened] = useState<ReadonlySet<T>>(() => new Set([value]))
  if (!opened.has(value)) setOpened(new Set(opened).add(value))
  return (
    <Tabs
      selectedKey={value}
      onSelectionChange={(k) => {
        const picked = tabs.find((tab) => tab.value === k)
        if (picked) onChange(picked.value)
      }}
      className={s.tabs}
    >
      <TabList aria-label={label} className={s.segmented}>
        {tabs.map((tab) => (
          <Tab key={tab.value} id={tab.value} className={s.item} onPressStart={ripple}>
            {tab.icon && <Icon name={tab.icon} size={18} />}
            {tab.label}
          </Tab>
        ))}
      </TabList>
      {tabs.map((tab) => (
        <TabPanel key={tab.value} id={tab.value} className={s.panel} shouldForceMount={opened.has(tab.value)}>
          {tab.content}
        </TabPanel>
      ))}
    </Tabs>
  )
}
