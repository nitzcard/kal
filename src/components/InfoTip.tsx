import type { ReactNode } from 'react'
import { Dialog, DialogTrigger, OverlayArrow, Popover } from 'react-aria-components'
import { Button } from './Button'
import { Icon } from './ui'
import s from './InfoTip.module.css'

/** An (i) button that opens a short explanation in a bubble pointing back at it. */
export function InfoTip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <DialogTrigger>
      <Button className="icon-btn small" aria-label={label}>
        <Icon name="info" size={18} />
      </Button>
      <Popover className={`${s.popover} pop-bottom`} offset={10}>
        <OverlayArrow className={`${s.arrow} pop-arrow`}>
          <svg width={16} height={8} viewBox="0 0 16 8" aria-hidden="true">
            <path d="M0 0L8 8L16 0" />
          </svg>
        </OverlayArrow>
        <Dialog className={s.dialog} aria-label={label}>
          {children}
        </Dialog>
      </Popover>
    </DialogTrigger>
  )
}
