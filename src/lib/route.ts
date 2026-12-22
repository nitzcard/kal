import { afterHistoryMoves, layerDepth } from './backClose'
import { oneOf } from './guards'

export type Tab = 'diary' | 'stats' | 'research' | 'settings' | 'ask'
// Settings is always last; on wide screens it sits at the bottom of the side bar.
export const TABS: Tab[] = ['diary', 'stats', 'research', 'ask', 'settings']

/**
 * Where the app is: a page, plus one study (`/research/<pmid>`), the study guide (`/research/guide`) or the hidden docs viewer (`/docs`, `/docs/<name>`).
 * Plain paths (the History API). The Worker answers every path that isn't a file with the app (cloudflare.config.ts
 * `not_found_handling`), so a reload or a shared link opens the same page.
 */
export interface Route {
  tab: Tab
  study: string | null
  docs: string | null
}

export function parseRoute(pathname: string): Route {
  // `study` is a PubMed id, or `guide` for the how-to-read-a-study page.
  const study = /^\/research\/(\d+|guide)\/?$/.exec(pathname)?.[1] ?? null
  if (study) return { tab: 'research', study, docs: null }
  const docs = /^\/docs(?:\/(.*))?$/.exec(pathname)
  if (docs) {
    let name = docs[1] ?? ''
    try {
      name = decodeURIComponent(name)
    } catch {
      // malformed percent-encoding: the viewer shows its list
    }
    return { tab: 'diary', study: null, docs: name.replace(/\/$/, '') }
  }
  const page = pathname.replace(/^\/|\/$/g, '')
  // The Weight page is gone: its history and chart are on Progress, the weigh-in is in the diary.
  if (page === 'weight') return { tab: 'stats', study: null, docs: null }
  return { tab: oneOf(TABS, page) ?? 'diary', study: null, docs: null }
}

/** The path of a page: the diary is the home page. */
export const tabPath = (tab: Tab) => (tab === 'diary' ? '/' : `/${tab}`)

/** A docs file's name in the address: `docs/SOURCES.md` → `SOURCES`, `README.md` → `README`. */
export const docName = (file: string) => file.replace(/^docs\//, '').replace(/\.md$/i, '')

/**
 * The app used to route on the hash (`/#/settings`). An old link or bookmark of that kind, as the path it means now;
 * null when the hash is not an old route.
 */
export function pathFromOldHash(hash: string): string | null {
  const m = /^#\/(.*)$/.exec(hash)
  if (!m) return null
  const rest = m[1] ?? ''
  const doc = /^docs\/(.+)$/.exec(rest)
  if (doc?.[1]) return `/docs/${encodeURI(docName(safeDecode(doc[1])))}`
  return `/${rest}`.replace(/^\/diary\/?$/, '/')
}

const safeDecode = (s: string) => {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}

/**
 * Opens a path inside the app without reloading it; App listens for `popstate`. Over an open sheet the new page takes
 * the sheet's history entry (src/lib/backClose.ts), so Back from it returns to the page, not to a closed sheet.
 */
export function navigate(path: string) {
  // A sheet that just closed may still be taking its entry off: move once it has, or Back would land on the new page.
  afterHistoryMoves(() => {
    if (path === location.pathname + location.search + location.hash) return
    if (layerDepth() > 0) history.replaceState(null, '', path)
    else history.pushState(null, '', path)
    window.dispatchEvent(new PopStateEvent('popstate'))
  })
}

/**
 * Turns an old address into the one it means now, in place (no new history entry): a `#/…` route into its path, and
 * `/weight` (the Weight page moved into Progress) into `/stats`. True when it did.
 */
export function upgradeOldHash(): boolean {
  const path = pathFromOldHash(location.hash) ?? (/^\/weight\/?$/.test(location.pathname) ? '/stats' : null)
  if (path === null) return false
  history.replaceState(null, '', path)
  return true
}
