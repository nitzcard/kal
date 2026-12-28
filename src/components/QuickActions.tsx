import { useState, type ReactNode } from 'react'
import { toast } from '../lib/toast'
import { useStore } from '../store'
import { useT } from '../lib/i18n'
import { FeedbackSheet } from './FeedbackSheet'
import { Button } from './Button'
import { Icon } from './ui'

const darkNow = (theme: 'system' | 'light' | 'dark') =>
  theme === 'dark' ||
  (theme === 'system' && typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches)

/**
 * Light/dark mode in one tap, Send feedback and Sign out: plain icons at the end of every page's title row (the diary's date
 * row), so they scroll away with the page and never cover what it shows. `children`: the page's own title-row
 * controls, which sit just before them. Signed out: only the children.
 */
export function QuickActions({ children }: { children?: ReactNode }) {
  const { t } = useT()
  const theme = useStore((s) => s.settings.theme)
  const signedOut = useStore((s) => s.status === 'signedOut')
  const setSettings = useStore((s) => s.setSettings)
  const signOut = useStore((s) => s.signOut)
  const [leaving, setLeaving] = useState(false)
  const [feedback, setFeedback] = useState(false)
  const dark = darkNow(theme)
  return (
    <div className="quick">
      {children}
      {!signedOut && (
        <>
          <Button
            className="icon-btn quick-btn"
            aria-label={t(dark ? 'toLightMode' : 'toDarkMode')}
            onPress={() => setSettings({ theme: dark ? 'light' : 'dark' })}
          >
            <Icon name={dark ? 'sun' : 'moon'} size={20} />
          </Button>
          <Button className="icon-btn quick-btn" aria-label={t('feedback')} onPress={() => setFeedback(true)}>
            <Icon name="feedback" size={20} />
          </Button>
          <Button
            className="icon-btn quick-btn"
            aria-label={t('signOut')}
            isDisabled={leaving}
            onPress={async () => {
              setLeaving(true)
              if (!(await signOut())) toast(t('signOutFailed'))
              setLeaving(false)
            }}
          >
            <Icon name="logout" size={20} />
          </Button>
          <FeedbackSheet open={feedback} onClose={() => setFeedback(false)} />
        </>
      )}
    </div>
  )
}
