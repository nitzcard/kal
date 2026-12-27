import { useRef, useState } from 'react'
import { useT } from '../lib/i18n'
import { api, ApiError } from '../lib/api'
import { toast } from '../lib/toast'
import { captureScreen, pastedScreenshot } from '../lib/screenshot'
import { TextField } from './Field'
import { Button } from './Button'
import { Checkbox } from './Checkbox'
import { Sheet } from './Sheet'

/** What failed, in the person's words: no connection, the server isn't set up, GitHub refused, or the input is too big. */
function failureKey(e: unknown) {
  if (!(e instanceof ApiError)) return 'feedbackFailed'
  if (e.failure === 'unreachable') return 'feedbackOffline'
  if (e.failure === 'signedOut') return 'feedbackSignedOut'
  switch (e.status) {
    case 400:
      return 'feedbackTooBig'
    case 501:
      return 'feedbackOff'
    case 503:
      return 'feedbackToken'
    case 502:
    case 504:
      return 'feedbackGithub'
    default:
      return 'feedbackFailed'
  }
}

/** The feedback form: the message (and, if ticked, a screenshot of the screen under it) becomes a GitHub issue. */
export function FeedbackSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useT()
  const [feedback, setFeedback] = useState('')
  const [sending, setSending] = useState(false)
  /** Why sending or attaching an image failed, shown in the sheet itself (a toast would sit under it, or under the keyboard). */
  const [error, setError] = useState<string | null>(null)
  const [withShot, setWithShot] = useState(false)
  const [shot, setShot] = useState<string | null>(null)
  const shotRow = useRef<HTMLDivElement>(null)
  const takes = useRef(0) // a later tick or untick wins over a picture still being taken

  // Ticking takes the picture at once, of the screen under the sheet (the sheet left out), so the preview is what is sent.
  const tickShot = async (on: boolean, file?: File) => {
    const take = ++takes.current
    setError(null)
    setWithShot(on)
    setShot(null)
    if (!on) return
    let sheet: Element | null = shotRow.current
    while (sheet?.parentElement && sheet.parentElement !== document.body) sheet = sheet.parentElement
    try {
      const url = file ? await pastedScreenshot(file) : await captureScreen(sheet)
      if (take === takes.current) setShot(url)
    } catch {
      if (take !== takes.current) return
      setWithShot(false)
      setError(t(file ? 'pasteImageFailed' : 'screenshotFailed'))
    }
  }

  const close = () => {
    takes.current++
    setWithShot(false)
    setShot(null)
    setError(null)
    onClose()
  }

  const send = async () => {
    if (!feedback.trim() || sending || (withShot && !shot)) return
    setSending(true)
    setError(null)
    try {
      await api('POST', '/api/feedback', {
        message: feedback,
        page: location.pathname,
        browser: navigator.userAgent,
        ...(shot ? { screenshot: shot } : {}),
      })
      setFeedback('')
      close()
      toast(t('feedbackThanks'))
    } catch (e) {
      setError(t(failureKey(e)))
    } finally {
      setSending(false)
    }
  }

  return (
    <Sheet open={open} onClose={close} title={t('feedback')}>
      <div
        className="form"
        onPaste={(event) => {
          const image = Array.from(event.clipboardData.files).find((file) => file.type.startsWith('image/'))
          if (!image || sending) return
          if (!event.clipboardData.types.includes('text/plain')) event.preventDefault()
          void tickShot(true, image)
        }}
      >
        <TextField
          label={t('feedbackLabel')}
          value={feedback}
          onChange={(v) => {
            setFeedback(v)
            setError(null)
          }}
          rows={5}
          autoFocus
        />
        {!withShot && <p className="small muted">{t('pasteImage')}</p>}
        <div ref={shotRow} className="shot-row">
          <Checkbox checked={withShot} onChange={(on) => void tickShot(on)}>
            {t('attachScreenshot')}
          </Checkbox>
          {shot && <img className="shot" src={shot} alt={t('screenshot')} />}
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <Button
          className="btn primary"
          isDisabled={!feedback.trim() || sending || (withShot && !shot)}
          onPress={() => void send()}
        >
          {t('feedbackSend')}
        </Button>
      </div>
    </Sheet>
  )
}
