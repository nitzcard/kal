import { useState } from 'react'
import { Dialog, Heading, Modal, ModalOverlay } from 'react-aria-components'
import { useT } from '../lib/i18n'
import { Button } from './Button'
import { Chat } from './AskSheet'
import { AiSettings } from './AiSettings'
import { Sheet } from './Sheet'
import { Icon } from './ui'
import s from './AskPanel.module.css'

/**
 * Open chat in a panel that slides in from the side: ask anything about the diary. `data` is built when the panel opens
 * and goes to the chosen AI provider with every question; nothing is kept once it closes. The key button opens a modal
 * for the provider and API key (the same fields as Settings).
 */
export function AskPanel({
  open,
  onClose,
  title,
  data,
  goSettings,
}: {
  open: boolean
  onClose: () => void
  title: string
  data: () => unknown
  goSettings: () => void
}) {
  const { t } = useT()
  const [config, setConfig] = useState(false)
  return (
    <>
      <ModalOverlay isOpen={open} onOpenChange={(o) => !o && onClose()} isDismissable className={s.backdrop}>
        <Modal className={s.panel}>
          <Dialog className={s.dialog}>
            <header className={s.head}>
              <Heading slot="title" className={s.title}>
                {title}
              </Heading>
              <Button className="icon-btn" aria-label={t('askKey')} onPress={() => setConfig(true)}>
                <Icon name="gear" />
              </Button>
              <Button slot="close" className="icon-btn" aria-label={t('close')}>
                <Icon name="close" />
              </Button>
            </header>
            <div className={s.body}>{open && <Chat data={data} onConfigure={() => setConfig(true)} />}</div>
          </Dialog>
        </Modal>
      </ModalOverlay>
      <Sheet open={config} onClose={() => setConfig(false)} title={t('askKey')}>
        <div className="form">
          <AiSettings />
          <Button
            className="btn soft"
            onPress={() => {
              setConfig(false)
              onClose()
              goSettings()
            }}
          >
            {t('askOpenSettings')}
          </Button>
        </div>
      </Sheet>
    </>
  )
}
