import type { ReactNode } from 'react'
import { Dialog, DialogTrigger, Popover } from 'react-aria-components'
import { Button } from './Button'
import { Icon } from './ui'
import s from './InfoTip.module.css'

/** An (i) button that opens a short explanation over the screen. */
export function InfoTip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <DialogTrigger>
      <Button className="icon-btn small" aria-label={label}>
        <Icon name="info" size={18} />
      </Button>
      <Popover className={s.popover}>
        <Dialog className={s.dialog} aria-label={label}>
          {children}
        </Dialog>
      </Popover>
    </DialogTrigger>
  )
}
