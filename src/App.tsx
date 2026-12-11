import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { I18nProvider, Link } from 'react-aria-components'
import { useStore } from './store'
import { useT } from './lib/i18n'
import { addDays, todayKey } from './lib/date'
import { dayReport, rangeReport } from './lib/insights'
import { oneOf } from './lib/guards'
import { focusPageTitle } from './lib/screenFocus'
import { Icon } from './components/ui'
import { Button } from './components/Button'
import { ErrorBoundary } from './components/ErrorBoundary'
import { Toaster } from './components/Toast'
import { AskPanel } from './components/AskPanel'
import { DiaryGate } from './components/DiaryGate'
import Diary from './pages/Diary'
import SettingsPage from './pages/Settings'
import Docs from './pages/Docs'

// Chart-heavy pages load on first visit.
const loadWeight = () => import('./pages/Weight')
const loadStats = () => import('./pages/Stats')
const loadResearch = () => import('./pages/Research')
const WeightPage = lazy(loadWeight)
const Stats = lazy(loadStats)
const Research = lazy(loadResearch)

export type Tab = 'diary' | 'weight' | 'stats' | 'research' | 'settings'
const TABS: Tab[] = ['diary', 'weight', 'stats', 'research', 'settings']

// A shared link is `/research/<pmid>` (the server puts a preview in its head); the app itself routes on the hash.
const sharedPath = /^\/research\/(\d+)\/?$/.exec(location.pathname)
if (sharedPath) history.replaceState(null, '', `/#/research/${sharedPath[1]}`)

const readHash = (): Tab => {
  return oneOf(TABS, location.hash.replace('#/', '').replace(/^(research)\/\d+$/, '$1')) ?? 'diary'
}

/** A link to one study: `#/research/<pmid>`; null anywhere else. */
const readStudy = () => /^#\/research\/(\d+)$/.exec(location.hash)?.[1] ?? null

/** The hidden docs viewer: `#/docs` or `#/docs/<file>`; null anywhere else. */
const readDocs = () => {
  const m = /^#\/docs(?:\/(.*))?$/.exec(location.hash)
  return m ? decodeURI(m[1] ?? '') : null
}

export default function App() {
  const { t } = useT()
  const settings = useStore((s) => s.settings)
  const signedOut = useStore((s) => s.status === 'signedOut')
  const [tab, setTabState] = useState<Tab>(readHash)
  const [date, setDate] = useState(todayKey)
  const [docs, setDocs] = useState(readDocs)
  const [study, setStudy] = useState(readStudy)
  const [asking, setAsking] = useState(false)

  // An installed app can stay open for days: when it comes back after midnight,
  // move the diary from "yesterday" to the new today.
  const lastToday = useRef(todayKey())
  useEffect(() => {
    const check = () => {
      const now = todayKey()
      if (document.visibilityState !== 'visible' || now === lastToday.current) return
      const prev = lastToday.current
      lastToday.current = now
      setDate((d) => (d === prev ? now : d))
    }
    document.addEventListener('visibilitychange', check)
    window.addEventListener('focus', check)
    const id = window.setInterval(check, 60_000)
    return () => {
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('focus', check)
      window.clearInterval(id)
    }
  }, [])

  // Fetch the lazy pages once the app is up, so the first switch to one doesn't blank the screen (a flicker) while it loads.
  useEffect(() => {
    const id = window.setTimeout(() => void Promise.all([loadWeight(), loadStats(), loadResearch()]), 1000)
    return () => window.clearTimeout(id)
  }, [])

  const setTab = (next: Tab) => {
    location.hash = `/${next}`
    setTabState(next)
  }

  // A new page starts at its top, with focus on its title. Not on first load.
  const lastTab = useRef(tab)
  useEffect(() => {
    if (lastTab.current === tab) return
    lastTab.current = tab
    const app = document.querySelector('.app')
    if (app) app.scrollTop = 0
    focusPageTitle()
  }, [tab])

  useEffect(() => {
    const onHash = () => {
      setTabState(readHash())
      setDocs(readDocs())
      setStudy(readStudy())
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    const root = document.documentElement
    root.lang = settings.lang
    root.dir = settings.lang === 'he' ? 'rtl' : 'ltr'
  }, [settings.lang])

  useEffect(() => {
    const page = {
      diary: 'navDiary',
      weight: 'navWeight',
      stats: 'navStats',
      research: 'navResearch',
      settings: 'navSettings',
    } as const
    document.title = `${t(page[tab])} · ${t('appName')}`
  }, [tab, t])

  useEffect(() => {
    const root = document.documentElement
    const theme = settings.theme
    if (theme === 'system') root.removeAttribute('data-theme')
    else root.setAttribute('data-theme', theme)
    // `only` stops the browser's own "dark mode for websites" (Samsung Internet, Chrome) from darkening a page that
    // asked for light, and lets it leave alone one that already handles dark.
    document
      .querySelector('meta[name="color-scheme"]')
      ?.setAttribute('content', theme === 'system' ? 'light dark' : `only ${theme}`)
    // The browser bar follows the chosen theme, not only the phone's.
    for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
      const scheme = meta.dataset.scheme
      meta.media = theme === 'system' ? `(prefers-color-scheme: ${scheme})` : theme === scheme ? 'all' : 'not all'
    }
  }, [settings.theme])

  const labels: Record<Tab, string> = {
    diary: t('navDiary'),
    weight: t('navWeight'),
    stats: t('navStats'),
    research: t('navResearch'),
    settings: t('navSettings'),
  }
  const icons = { diary: 'diary', weight: 'scale', stats: 'chart', research: 'book', settings: 'gear' } as const

  return (
    // Locale drives React Aria's RTL keyboard handling and its built-in strings.
    <I18nProvider locale={settings.lang === 'he' ? 'he-IL' : 'en-US'}>
      <div className="app">
        <nav className="nav" aria-label={t('navMain')}>
          <div className="brand">
            <img src="/favicon.svg" alt="" width={32} height={32} />
            <span>{t('appName')}</span>
          </div>
          {TABS.map((k) => (
            <Link
              key={k}
              href={`#/${k}`}
              // Signed out: only the sign-in (diary) and the public research tab work.
              isDisabled={signedOut && k !== 'diary' && k !== 'research'}
              className={tab === k && docs === null ? 'nav-item on' : 'nav-item'}
              aria-current={tab === k && docs === null ? 'page' : undefined}
            >
              <Icon name={icons[k]} />
              <span>{labels[k]}</span>
            </Link>
          ))}
          <Button
            className="nav-item ask-nav"
            isDisabled={signedOut}
            onPress={() => setAsking(true)}
            aria-haspopup="dialog"
          >
            <Icon name="sparkles" />
            <span>{t('askNav')}</span>
          </Button>
        </nav>
        <main className="main">
          <ErrorBoundary key={docs === null ? tab : 'docs'}>
            {docs !== null ? (
              <Docs path={docs} />
            ) : (
              <DiaryGate openSignedOut={tab === 'research'}>
                <Suspense
                  fallback={
                    <div className="loader-screen" aria-busy="true">
                      <span className="loader" role="status" aria-label={t('loadingPage')} />
                    </div>
                  }
                >
                  {tab === 'diary' && <Diary date={date} setDate={setDate} goSettings={() => setTab('settings')} />}
                  {tab === 'weight' && <WeightPage />}
                  {tab === 'stats' && (
                    <Stats
                      openDay={(d) => {
                        setDate(d)
                        setTab('diary')
                      }}
                    />
                  )}
                  {tab === 'research' && <Research pmid={study} />}
                  {tab === 'settings' && <SettingsPage />}
                </Suspense>
              </DiaryGate>
            )}
          </ErrorBoundary>
        </main>
        <AskPanel
          open={asking}
          onClose={() => setAsking(false)}
          title={t('askPanelTitle')}
          goSettings={() => setTab('settings')}
          data={() => {
            const d = useStore.getState()
            const today = todayKey()
            return { today: dayReport(d, today), last90Days: rangeReport(d, addDays(today, -89), today) }
          }}
        />
        <Toaster />
      </div>
    </I18nProvider>
  )
}
