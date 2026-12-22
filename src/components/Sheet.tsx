import { useEffect, type ReactNode } from 'react'
import { Dialog, Heading, Modal, ModalOverlay } from 'react-aria-components'
import { useT } from '../lib/i18n'
import { toastQueue } from '../lib/toast'
import { useBackClose } from '../lib/backClose'
import { useSwipeClose } from '../lib/swipeClose'
import { Button } from './Button'
import { Icon } from './ui'
import s from './Sheet.module.css'

/**
 * Bottom sheet (centered dialog on wide screens). React Aria moves focus in on
 * open, traps Tab, restores focus on close, hides the page behind it from
 * assistive tech, locks scroll, and closes on Escape, a backdrop tap, a swipe down
 * anywhere on it, or the phone's Back.
 */
export function Sheet({
  open,
  onClose,
  title,
  tall = false,
  children,
}: {
  open: boolean
  onClose: () => void
  title: string
  /** Fill most of a phone's height, so the sheet keeps its size as its content changes. */
  tall?: boolean
  children: ReactNode
}) {
  const { t } = useT()
  const swipeRef = useSwipeClose(onClose)
  useBackClose(open, onClose)
  // Opening a sheet moves on from what the page last said: its toast (e.g. Undo for a deleted food) goes.
  useEffect(() => {
    if (open) toastQueue.clear()
  }, [open])
  return (
    <ModalOverlay isOpen={open} onOpenChange={(o) => !o && onClose()} isDismissable className={s.backdrop}>
      <Modal ref={swipeRef} className={tall ? `${s.sheet} ${s.tall}` : s.sheet}>
        <Dialog className={s.dialog}>
          <div className={s.drag} data-drag>
            <div className={s.handle} aria-hidden="true" />
            <header className={s.head}>
              <Heading slot="title" className={s.title}>
                {title}
              </Heading>
              <Button slot="close" className="icon-btn" aria-label={t('close')}>
                <Icon name="close" />
              </Button>
            </header>
          </div>
          <div className={s.body}>{children}</div>
        </Dialog>
      </Modal>
    </ModalOverlay>
  )
}
