import { useState } from 'react'
import { useStore } from '../store'
import { useT } from '../lib/i18n'
import { FeedbackSheet } from './FeedbackSheet'
import { Button } from './Button'
import { Icon } from './ui'

const darkNow = (theme: 'system' | 'light' | 'dark') =>
  theme === 'dark' ||
  (theme === 'system' && typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches)

/** Light/dark mode in one tap, and Send feedback: two round buttons floating at the bottom corner opposite the + button, where a thumb reaches. */
export function QuickActions({ aboveInput = false }: { aboveInput?: boolean }) {
  const { t } = useT()
  const theme = useStore((s) => s.settings.theme)
  const setSettings = useStore((s) => s.setSettings)
  const [feedback, setFeedback] = useState(false)
  const dark = darkNow(theme)
  return (
    <div className={aboveInput ? 'quick above-input' : 'quick'}>
      <Button
        className="icon-btn quick-btn"
        aria-label={t(dark ? 'toLightMode' : 'toDarkMode')}
        onPress={() => setSettings({ theme: dark ? 'light' : 'dark' })}
      >
        <Icon name={dark ? 'sun' : 'moon'} size={22} />
      </Button>
      <Button className="icon-btn quick-btn" aria-label={t('feedback')} onPress={() => setFeedback(true)}>
        <Icon name="feedback" size={22} />
      </Button>
      <FeedbackSheet open={feedback} onClose={() => setFeedback(false)} />
    </div>
  )
}
