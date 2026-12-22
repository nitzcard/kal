import { Dialog, Heading, Modal, ModalOverlay } from 'react-aria-components'
import { useT } from '../lib/i18n'
import { useBackClose } from '../lib/backClose'
import { useSwipeClose } from '../lib/swipeClose'
import { Button } from './Button'
import sheet from './Sheet.module.css'

export interface Question {
  title: string
  message: string
  action: string
  run: () => void
}

/** "Are you sure?" before something that can't be undone. Focus starts on Cancel; a swipe down cancels too. */
export function ConfirmDialog({ question, onClose }: { question: Question | null; onClose: () => void }) {
  const { t } = useT()
  const swipeRef = useSwipeClose(onClose)
  useBackClose(question !== null, onClose)
  return (
    <ModalOverlay isOpen={question !== null} onOpenChange={(o) => !o && onClose()} className={sheet.backdrop}>
      <Modal ref={swipeRef} className={sheet.sheet}>
        {question && (
          <Dialog role="alertdialog" className={sheet.dialog} aria-describedby="confirm-message">
            <div className={`${sheet.body} form`}>
              <Heading slot="title" className={sheet.title}>
                {question.title}
              </Heading>
              <p id="confirm-message">{question.message}</p>
              <div className="row-end">
                <Button className="btn soft" onPress={onClose} autoFocus>
                  {t('cancel')}
                </Button>
                <Button
                  className="btn danger-ghost"
                  onPress={() => {
                    onClose()
                    question.run()
                  }}
                >
                  {question.action}
                </Button>
              </div>
            </div>
          </Dialog>
        )}
      </Modal>
    </ModalOverlay>
  )
}
