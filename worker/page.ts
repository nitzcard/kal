/**
 * `POST /api/page`: reads a food page for the app (the browser can't: other sites don't allow it). Only public web
 * addresses are fetched, and every redirect is checked again, so the Worker can't be pointed at internal hosts.
 */
import { decodePage, extractPageFood } from '../src/lib/pageFood'

const PAGE_TIMEOUT_MS = 10_000
/** Most of a page read: product pages are big, but the nutrition table never needs more. */
const MAX_PAGE_BYTES = 3_000_000

/** A public web address: http(s), a domain name (no IP literals, localhost or internal names), default port. */
export function publicUrl(raw: string): URL | null {
  let u: URL
  try {
    u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`)
  } catch {
    return null
  }
  const host = u.hostname.toLowerCase().replace(/\.$/, '') // "localhost." is localhost
  if (!/^https?:$/.test(u.protocol) || u.port || u.username || u.password) return null
  if (!host.includes('.') || /^[\d.]+$/.test(host) || host.startsWith('[')) return null
  if (/(^|\.)(localhost|local|internal|lan|home\.arpa)$/.test(host)) return null
  return u
}

/** Most redirects a page read follows. */
const MAX_REDIRECTS = 5

/** Fetch a page, following redirects by hand so every hop is checked with `publicUrl`, not only the first address. */
async function fetchPublic(url: URL, init: RequestInit): Promise<Response | null> {
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await fetch(url, { ...init, redirect: 'manual' }).catch(() => null)
    if (!res || res.status < 300 || res.status > 399) return res
    const location = res.headers.get('Location')
    void res.body?.cancel().catch(() => {})
    let next: URL | null = null
    try {
      next = location ? publicUrl(new URL(location, url).href) : null
    } catch {
      next = null
    }
    if (!next) return null
    url = next
  }
  return null
}

/** Fetch a food page for the app (the browser can't: other sites don't allow it) and read its nutrition values. */
export async function readPage(url: URL) {
  const res = await fetchPublic(url, {
    headers: {
      // Shops answer a plain browser; a bot name gets a block page.
      'User-Agent':
        'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Mobile Safari/537.36',
      Accept: 'text/html,application/xhtml+xml',
      'Accept-Language': 'he-IL,he;q=0.9,en;q=0.8',
    },
    signal: AbortSignal.timeout(PAGE_TIMEOUT_MS),
  })
  if (!res?.ok || !res.body || !/html|xml|text/.test(res.headers.get('Content-Type') ?? '')) return null
  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    while (size < MAX_PAGE_BYTES) {
      const { done, value } = await reader.read()
      if (done) break
      chunks.push(value)
      size += value.byteLength
    }
  } catch {
    return null // cut off or timed out half way
  }
  void reader.cancel().catch(() => {})
  const html = decodePage(new Uint8Array(await new Blob(chunks).arrayBuffer()), res.headers.get('Content-Type'))
  return extractPageFood(html)
}
