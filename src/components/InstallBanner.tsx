import { useState } from 'react'
import { useT } from '../lib/i18n'
import { isIos, useInstall } from '../lib/install'
import { toast } from '../lib/toast'
import { Button } from './Button'
import { Icon } from './ui'

/** Phones and tablets only: on a desktop the install button in Settings is enough. */
const isTouch = () => window.matchMedia?.('(pointer: coarse)').matches ?? false

const DISMISSED_KEY = 'kal-install-dismissed'

/** A one-line, dismissible suggestion to install the app. Shown only where installing is possible and not yet done. */
export function InstallBanner() {
  const { t } = useT()
  const { installed, canPrompt, install } = useInstall()
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(DISMISSED_KEY) === '1')
  if (installed || dismissed || !isTouch() || !(canPrompt || isIos())) return null

  const dismiss = () => {
    localStorage.setItem(DISMISSED_KEY, '1')
    setDismissed(true)
  }

  return (
    <div className="card install-banner">
      <span className="grow">{t('installSuggest')}</span>
      <Button
        className="btn soft small"
        onPress={() =>
          void install().then((r) => {
            if (r === 'manual') toast(t('installManual'))
            else if (r === 'accepted') dismiss()
          })
        }
      >
        {t('installApp')}
      </Button>
      <Button className="icon-btn" onPress={dismiss} aria-label={t('close')}>
        <Icon name="close" />
      </Button>
    </div>
  )
}
