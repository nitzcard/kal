import { useState, type ReactNode } from 'react'
import { Dialog, DialogTrigger, Heading, Modal, ModalOverlay } from 'react-aria-components'
import { useT } from '../lib/i18n'
import { useBackClose } from '../lib/backClose'
import { Button } from './Button'
import { Icon } from './ui'
import s from './InfoTip.module.css'

/** An (i) button that opens a short explanation in a modal in the middle of the screen. */
export function InfoTip({ label, children }: { label: string; children: ReactNode }) {
  const { t } = useT()
  const [open, setOpen] = useState(false)
  useBackClose(open, () => setOpen(false))
  return (
    <DialogTrigger isOpen={open} onOpenChange={setOpen}>
      <Button className="icon-btn small" aria-label={label}>
        <Icon name="info" size={18} />
      </Button>
      <ModalOverlay isDismissable className={s.backdrop}>
        <Modal className={s.modal}>
          <Dialog className={s.dialog}>
            {({ close }) => (
              <>
                <Heading slot="title" className="sr-only">
                  {label}
                </Heading>
                {children}
                <Button className="btn soft" onPress={close}>
                  {t('close')}
                </Button>
              </>
            )}
          </Dialog>
        </Modal>
      </ModalOverlay>
    </DialogTrigger>
  )
}
