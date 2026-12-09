import type { ResearchPaper } from '../src/schema'

type Lang = 'en' | 'he'

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s)

/** Hebrew unless the visitor asks for English first; link-preview crawlers send no language, so they get Hebrew. */
export function pickLang(acceptLanguage: string | null): Lang {
  const first = (acceptLanguage ?? '').trim().slice(0, 2).toLowerCase()
  return first === 'en' ? 'en' : 'he'
}

/** The title and description a chat app shows under a link to one study. */
export function studyPreview(p: ResearchPaper, lang: Lang) {
  const title = p.card?.[lang].title ?? p.title
  const body = p.card?.[lang].conclusion ?? p.summary?.[lang] ?? p.conclusion
  return { title: clip(title, 120), description: clip(body, 200) }
}

/** The page's own <title> plus Open Graph / Twitter tags, put in the app's index.html before it is served. */
export function withPreview(html: string, p: ResearchPaper, lang: Lang, url: string): string {
  const { title, description } = studyPreview(p, lang)
  const t = escapeHtml(title)
  const d = escapeHtml(description)
  const tags = [
    `<meta name="description" content="${d}" />`,
    `<meta property="og:type" content="article" />`,
    `<meta property="og:site_name" content="Kal" />`,
    `<meta property="og:title" content="${t}" />`,
    `<meta property="og:description" content="${d}" />`,
    `<meta property="og:url" content="${escapeHtml(url)}" />`,
    `<meta property="og:image" content="${escapeHtml(new URL('/apple-touch-icon.png', url).href)}" />`,
    `<meta name="twitter:card" content="summary" />`,
  ].join('\n    ')
  return html.replace(/<title>[^<]*<\/title>/, () => `<title>${t} · Kal</title>\n    ${tags}`)
}
