import { useState } from 'react'
import { useStore } from '../store'
import { useT, type DictKey } from '../lib/i18n'
import { Button } from './Button'
import { LangSwitch } from './LangSwitch'
import { Sheet } from './Sheet'
import s from './Welcome.module.css'

/** Remembered in this browser once the welcome has been closed, so a visitor sees it once. */
export const WELCOMED_KEY = 'kal-welcomed'

function seen() {
  try {
    return localStorage.getItem(WELCOMED_KEY) === '1'
  } catch {
    return true // storage blocked: it could never be remembered, so don't show it on every open
  }
}

const POINTS: [DictKey, DictKey][] = [
  ['welcomeFoodHead', 'welcomeFood'],
  ['welcomeTdeeHead', 'welcomeTdee'],
  ['welcomeKeyHead', 'welcomeKey'],
  ['welcomeMcpHead', 'welcomeMcp'],
  ['welcomeResearchHead', 'welcomeResearch'],
]

/**
 * "What is Kal?": a short pitch for a first-time visitor (signed out, never closed it in this browser), as a bottom
 * sheet closed with one tap (the button, ×, a tap outside, a swipe down, Back). A signed-in person never sees it.
 */
export function Welcome() {
  const { t } = useT()
  const signedOut = useStore((st) => st.status === 'signedOut')
  const [closed, setClosed] = useState(seen)
  const close = () => {
    setClosed(true)
    try {
      localStorage.setItem(WELCOMED_KEY, '1')
    } catch {
      // nothing to remember it in
    }
  }
  return (
    <Sheet open={signedOut && !closed} onClose={close} title={t('welcomeTitle')}>
      <p className={s.lead}>{t('welcomeLead')}</p>
      <ul className={s.points}>
        {POINTS.map(([head, line]) => (
          <li key={head}>
            <b>{t(head)}</b> {t(line)}
          </li>
        ))}
      </ul>
      <div className={s.actions}>
        <Button className="btn primary" onPress={close}>
          {t('welcomeStart')}
        </Button>
        <LangSwitch />
      </div>
    </Sheet>
  )
}
