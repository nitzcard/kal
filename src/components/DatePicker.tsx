import { parseDate } from '@internationalized/date'
import { useState, type ReactNode } from 'react'
import {
  Calendar,
  CalendarCell,
  CalendarGrid,
  DateInput,
  DatePicker,
  DateSegment,
  Dialog,
  DialogTrigger,
  Group,
  Heading,
  Label,
  Popover,
} from 'react-aria-components'
import { useT } from '../lib/i18n'
import { useBackClose } from '../lib/backClose'
import { useSwipeClose } from '../lib/swipeClose'
import { Button } from './Button'
import { Icon } from './ui'
import s from './DatePicker.module.css'

/** Month grid; arrow keys move by day and week, mirrored in RTL. Dates are 'YYYY-MM-DD' keys. */
/** `marked` days (e.g. days with food) get a dot under the number. */
function MonthCalendar(props: {
  value?: string
  max: string
  onChange?: (v: string) => void
  marked?: ReadonlySet<string>
}) {
  const { t } = useT()
  const controlled = props.onChange
    ? {
        'aria-label': t('date'),
        value: props.value ? parseDate(props.value) : null,
        onChange: (d: { toString: () => string }) => props.onChange?.(d.toString()),
        autoFocus: true,
      }
    : {}
  return (
    <Calendar {...controlled} maxValue={parseDate(props.max)} className={s.calendar}>
      {/* Not a <header>: inside the popup it would be a second "banner" landmark. */}
      <div className={s.head}>
        <Button slot="previous" className="icon-btn small">
          <Icon name="prev" size={18} />
        </Button>
        <Heading className={s.month} />
        <Button slot="next" className="icon-btn small">
          <Icon name="next" size={18} />
        </Button>
      </div>
      <CalendarGrid className={s.grid}>
        {(date) => (
          <CalendarCell date={date} className={s.cell}>
            {({ formattedDate }) => (
              <>
                {formattedDate}
                {props.marked?.has(date.toString()) && <span className={s.dot} data-testid="day-dot" />}
              </>
            )}
          </CalendarCell>
        )}
      </CalendarGrid>
    </Calendar>
  )
}

/** A form field: typeable day / month / year segments plus a calendar button. */
export function DateField({
  label,
  value,
  max,
  onChange,
}: {
  label: string
  value: string
  max: string
  onChange: (v: string) => void
}) {
  const [open, setOpen] = useState(false)
  const swipeRef = useSwipeClose(() => setOpen(false))
  useBackClose(open, () => setOpen(false))
  return (
    <DatePicker
      className="field"
      isOpen={open}
      onOpenChange={setOpen}
      value={parseDate(value)}
      maxValue={parseDate(max)}
      // Segments report null while incomplete, and may pass through out-of-range dates while typing.
      onChange={(d) => d && d.year >= 1900 && d.toString() <= max && onChange(d.toString())}
      shouldForceLeadingZeros
    >
      <Label>{label}</Label>
      <Group className={s.group}>
        <DateInput className={s.input}>
          {(segment) => <DateSegment segment={segment} className={s.segment} />}
        </DateInput>
        <Button className="icon-btn small">
          <Icon name="calendar" size={18} />
        </Button>
      </Group>
      <Popover ref={swipeRef} className={`${s.popover} pop-bottom`}>
        <Dialog className={s.dialog}>
          <MonthCalendar max={max} />
        </Dialog>
      </Popover>
    </DatePicker>
  )
}

/** A button showing `children` that opens a calendar. */
export function DateButton({
  label,
  value,
  max,
  onChange,
  className,
  children,
  marked,
}: {
  label: string
  value: string
  max: string
  onChange: (v: string) => void
  className?: string
  children: ReactNode
  marked?: ReadonlySet<string>
}) {
  const [open, setOpen] = useState(false)
  const swipeRef = useSwipeClose(() => setOpen(false))
  useBackClose(open, () => setOpen(false))
  return (
    <DialogTrigger isOpen={open} onOpenChange={setOpen}>
      <Button className={className} aria-label={label}>
        {children}
      </Button>
      {/* No <Dialog> inside: the popover is then the dialog itself, so its hidden dismiss buttons are inside it too. */}
      <Popover ref={swipeRef} className={`${s.popover} ${s.dialog} pop-bottom`} aria-label={label}>
        <MonthCalendar
          value={value}
          max={max}
          marked={marked}
          onChange={(v) => {
            setOpen(false)
            onChange(v)
          }}
        />
      </Popover>
    </DialogTrigger>
  )
}
