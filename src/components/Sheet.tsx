import type { ReactNode } from 'react'
import { Dialog, Heading, Modal, ModalOverlay } from 'react-aria-components'
import { useT } from '../lib/i18n'
import { Button } from './Button'
import { Icon } from './ui'
import s from './Sheet.module.css'

/**
 * Bottom sheet (centered dialog on wide screens). React Aria moves focus in on
 * open, traps Tab, restores focus on close, hides the page behind it from
 * assistive tech, locks scroll, and closes on Escape or a backdrop tap.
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
  return (
    <ModalOverlay isOpen={open} onOpenChange={(o) => !o && onClose()} isDismissable className={s.backdrop}>
      <Modal className={tall ? `${s.sheet} ${s.tall}` : s.sheet}>
        <Dialog className={s.dialog}>
          <header className={s.head}>
            <Heading slot="title" className={s.title}>
              {title}
            </Heading>
            <Button slot="close" className="icon-btn" aria-label={t('close')}>
              <Icon name="close" />
            </Button>
          </header>
          <div className={s.body}>{children}</div>
        </Dialog>
      </Modal>
    </ModalOverlay>
  )
}
