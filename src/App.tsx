import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { I18nProvider, Link, RouterProvider } from 'react-aria-components'
import { useStore } from './store'
import { useT } from './lib/i18n'
import { todayKey } from './lib/date'
import { navigate, parseRoute, TABS, tabPath, upgradeOldHash, type Tab } from './lib/route'
import { focusPageTitle } from './lib/screenFocus'
import { keepShownDay, restoreShownDay } from './lib/shownDay'
import { justUpdated } from './lib/updates'
import { toast, toastQueue } from './lib/toast'
import { Icon } from './components/ui'
import { ErrorBoundary } from './components/ErrorBoundary'
import { Toaster } from './components/Toast'
import { DiaryGate } from './components/DiaryGate'
import { Welcome } from './components/Welcome'
import Diary from './pages/Diary'
import { loadAddFood, loadChat, loadRecalc } from './lib/lazyParts'

// Only the diary is in the first download; every other page loads on first visit (or in the background, below).
const loadStats = () => import('./pages/Stats')
const loadResearch = () => import('./pages/Research')
const loadSettings = () => import('./pages/Settings')
const loadAsk = () => import('./pages/Ask')
const Stats = lazy(loadStats)
const Research = lazy(loadResearch)
const SettingsPage = lazy(loadSettings)
const Ask = lazy(loadAsk)
// The hidden docs viewer (and its Markdown renderer) is never fetched ahead.
const Docs = lazy(() => import('./pages/Docs'))

export default function App() {
  const { t } = useT()
  const settings = useStore((s) => s.settings)
  const signedOut = useStore((s) => s.status === 'signedOut')
  const [route, setRoute] = useState(() => {
    upgradeOldHash() // old `#/…` links and bookmarks open the page they meant, at its plain path
    return parseRoute(location.pathname)
  })
  const { tab, docs, study } = route
  const [date, setDate] = useState(() => restoreShownDay())
  useEffect(() => keepShownDay(date), [date])
  // After the app reloaded itself for a new version (src/lib/updates.ts), say so.
  useEffect(() => {
    if (justUpdated()) toast(t('appUpdated'))
  }, [t])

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
    const id = window.setTimeout(
      () =>
        void Promise.all([
          loadAddFood(),
          loadChat(),
          loadRecalc(),
          loadStats(),
          loadResearch(),
          loadSettings(),
          loadAsk(),
        ]),
      1000,
    )
    return () => window.clearTimeout(id)
  }, [])

  const setTab = (next: Tab) => navigate(tabPath(next))

  // A new page starts at its top, with focus on its title, and the last page's toast goes with it. Not on first load.
  const lastRoute = useRef(route)
  useEffect(() => {
    if (lastRoute.current === route) return
    lastRoute.current = route
    toastQueue.clear()
    const app = document.querySelector('.app')
    if (app) app.scrollTop = 0
    focusPageTitle()
  }, [route])

  useEffect(() => {
    // Back closing a sheet (src/lib/backClose.ts) stays on the same page: keep the route so nothing re-renders.
    const onMove = () =>
      setRoute((was) => {
        const now = parseRoute(location.pathname)
        return now.tab === was.tab && now.study === was.study && now.docs === was.docs ? was : now
      })
    // An old `#/…` link opened while the app is up becomes its path too.
    const onHash = () => upgradeOldHash() && onMove()
    window.addEventListener('popstate', onMove)
    window.addEventListener('hashchange', onHash)
    return () => {
      window.removeEventListener('popstate', onMove)
      window.removeEventListener('hashchange', onHash)
    }
  }, [])

  useEffect(() => {
    const root = document.documentElement
    root.lang = settings.lang
    root.dir = settings.lang === 'he' ? 'rtl' : 'ltr'
  }, [settings.lang])

  useEffect(() => {
    const page = {
      diary: 'navDiary',
      stats: 'navStats',
      research: 'navResearch',
      settings: 'navSettings',
      ask: 'askNav',
    } as const
    document.title = `${t(docs !== null ? 'docsTitle' : study === 'guide' ? 'researchGuide' : page[tab])} · ${t('appName')}`
  }, [tab, docs, study, t])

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

  const pageLoader = (
    <div className="loader-screen" aria-busy="true">
      <span className="loader" role="status" aria-label={t('loadingPage')} />
    </div>
  )

  const labels: Record<Tab, string> = {
    diary: t('navDiary'),
    stats: t('navStats'),
    research: t('navResearch'),
    settings: t('navSettings'),
    ask: t('askNav'),
  }
  const icons = {
    diary: 'diary',
    stats: 'chart',
    research: 'book',
    settings: 'gear',
    ask: 'sparkles',
  } as const

  const navLink = (k: Tab) => (
    <Link
      key={k}
      href={tabPath(k)}
      className={`nav-item${k === 'ask' ? ' ask-nav' : ''}${k === 'settings' ? ' settings-nav' : ''}${tab === k && docs === null ? ' on' : ''}`}
      aria-current={tab === k && docs === null ? 'page' : undefined}
    >
      <Icon name={icons[k]} />
      <span>{labels[k]}</span>
    </Link>
  )

  return (
    // Locale drives React Aria's RTL keyboard handling and its built-in strings.
    <I18nProvider locale={settings.lang === 'he' ? 'he-IL' : 'en-US'}>
      {/* Every react-aria Link with a path of ours moves inside the app instead of reloading the page. */}
      <RouterProvider navigate={navigate}>
        <div className="app">
          <nav className="nav" aria-label={t('navMain')}>
            <div className="brand">
              <img src="/favicon.svg" alt="" width={32} height={32} />
              <span>{t('appName')}</span>
            </div>
            {signedOut ? (
              // Signed out, only the public research page and the sign-in (the diary's address) can be opened.
              <>
                {navLink('research')}
                <Link
                  href={tabPath('diary')}
                  className={`nav-item settings-nav${tab !== 'research' && docs === null ? ' on' : ''}`}
                  aria-current={tab !== 'research' && docs === null ? 'page' : undefined}
                >
                  <Icon name="login" />
                  <span>{t('signIn')}</span>
                </Link>
              </>
            ) : (
              TABS.map(navLink)
            )}
          </nav>
          <main className="main">
            <ErrorBoundary key={docs === null ? tab : 'docs'}>
              {docs !== null ? (
                <Suspense fallback={pageLoader}>
                  <Docs path={docs} />
                </Suspense>
              ) : (
                <DiaryGate openSignedOut={tab === 'research'}>
                  <Suspense fallback={pageLoader}>
                    {tab === 'diary' && <Diary date={date} setDate={setDate} goSettings={() => setTab('settings')} />}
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
                    {tab === 'ask' && <Ask goSettings={() => setTab('settings')} />}
                  </Suspense>
                </DiaryGate>
              )}
            </ErrorBoundary>
          </main>
          <Toaster />
          <Welcome />
        </div>
      </RouterProvider>
    </I18nProvider>
  )
}
