import { useState } from 'react'
import { Dialog, Heading, Modal, ModalOverlay } from 'react-aria-components'
import { useT } from '../lib/i18n'
import { agentSystemPrompt } from '../lib/ai'
import { appAgent } from '../lib/appAgent'
import { todayKey } from '../lib/date'
import { Button } from './Button'
import { Chat } from './AskSheet'
import { AiSettings } from './AiSettings'
import { Sheet } from './Sheet'
import { Icon } from './ui'
import s from './AskPanel.module.css'

/**
 * Open chat in a panel that slides in from the side: ask anything about the diary, or tell it to change something. The
 * model uses tools (src/lib/tools.ts) to look up just the days it needs and to edit the diary; the free provider can't
 * call tools, so it gets `data` (a summary built when the panel opens) with every question instead. Nothing is kept
 * once it closes. The key button opens a modal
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
  const { t, lang } = useT()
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
            <div className={s.body}>
              {open && (
                <Chat
                  data={data}
                  agent={{ system: () => agentSystemPrompt(lang, todayKey()), ...appAgent }}
                  onConfigure={() => setConfig(true)}
                />
              )}
            </div>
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
