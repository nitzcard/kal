import { useState } from 'react'
import { useT } from '../../lib/i18n'
import { api } from '../../lib/api'
import { toast } from '../../lib/toast'
import { TextField } from '../../components/Field'
import { Button } from '../../components/Button'
import { Sheet } from '../../components/Sheet'

/** The Feedback button and its sheet: the message goes to the app's owner. */
export function Feedback() {
  const { t } = useT()
  const [open, setOpen] = useState(false)
  const [feedback, setFeedback] = useState('')
  const [sending, setSending] = useState(false)

  const send = async () => {
    if (!feedback.trim() || sending) return
    setSending(true)
    try {
      await api('POST', '/api/feedback', { message: feedback })
      setFeedback('')
      setOpen(false)
      toast(t('feedbackThanks'))
    } catch {
      toast(t('feedbackFailed'))
    } finally {
      setSending(false)
    }
  }

  return (
    <>
      <section className="card form">
        <Button className="btn soft" onPress={() => setOpen(true)}>
          {t('feedback')}
        </Button>
      </section>
      <Sheet open={open} onClose={() => setOpen(false)} title={t('feedback')}>
        <div className="form">
          <TextField label={t('feedbackLabel')} value={feedback} onChange={setFeedback} rows={5} autoFocus />
          <Button className="btn" isDisabled={!feedback.trim() || sending} onPress={() => void send()}>
            {t('feedbackSend')}
          </Button>
        </div>
      </Sheet>
    </>
  )
}
