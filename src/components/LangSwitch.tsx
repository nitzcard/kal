import { useStore } from '../store'
import { Button } from './Button'

/** Switches the app between Hebrew and English before sign-in, when the Settings tab is out of reach. */
export function LangSwitch() {
  const lang = useStore((s) => s.settings.lang)
  const setSettings = useStore((s) => s.setSettings)
  const other = lang === 'he' ? 'en' : 'he'
  return (
    <Button className="btn soft small" onPress={() => setSettings({ lang: other })}>
      <span lang={other}>{other === 'he' ? 'עברית' : 'English'}</span>
    </Button>
  )
}
