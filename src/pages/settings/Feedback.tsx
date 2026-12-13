import { useState } from 'react'
import { useT } from '../../lib/i18n'
import { Button } from '../../components/Button'
import { FeedbackSheet } from '../../components/FeedbackSheet'

/** The Feedback button in Settings. */
export function Feedback() {
  const { t } = useT()
  const [open, setOpen] = useState(false)
  return (
    <>
      <section className="card form">
        <Button className="btn primary" onPress={() => setOpen(true)}>
          {t('feedback')}
        </Button>
      </section>
      <FeedbackSheet open={open} onClose={() => setOpen(false)} />
    </>
  )
}
