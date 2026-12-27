import { Marked } from 'marked'
import { docName } from './route'

/** Every Markdown file of the project (not dependencies, tool settings or build output), loaded when opened. */
const files = import.meta.glob<string>(['/**/*.md', '!/node_modules/**', '!/.claude/**', '!/dist/**'], {
  query: '?raw',
  import: 'default',
})

// Keep the existing /docs/CLAUDE address and show the referenced guidance only once.
files['/CLAUDE.md'] = files['/AGENTS.md']!
delete files['/AGENTS.md']

/** Paths without the leading slash, the root's files first. */
export const docPaths = Object.keys(files)
  .map((p) => p.slice(1))
  .toSorted((a, b) => Number(a.includes('/')) - Number(b.includes('/')) || a.localeCompare(b))

export const loadDoc = (path: string): Promise<string> | null => files[`/${path}`]?.() ?? null

/** The file a viewer address names (`SOURCES` → `docs/SOURCES.md`), or undefined. */
export const docFile = (name: string) => docPaths.find((p) => docName(p) === name)

/** The viewer's address of a file. */
export const docHref = (file: string) => `/docs/${encodeURI(docName(file))}`

/** A link inside `from` to another file, as a project path ('docs/a.md' + '../README.md#x' → 'README.md#x'). */
function resolveDoc(from: string, href: string) {
  const url = new URL(href, `http://doc/${from}`)
  return `${decodeURIComponent(url.pathname.slice(1))}${url.hash}`
}

/** Markdown to HTML. Links to other .md files stay inside the viewer; the rest open as written. Our own files only. */
export function renderDoc(markdown: string, from: string): string {
  const marked = new Marked({
    renderer: {
      link({ href, title, tokens }) {
        const text = this.parser.parseInline(tokens)
        const t = title ? ` title="${title}"` : ''
        if (/^[a-z][a-z0-9+.-]*:/i.test(href))
          return `<a href="${href}"${t} target="_blank" rel="noreferrer">${text}</a>`
        const target = resolveDoc(from, href)
        const [file] = target.split('#')
        if (file && docPaths.includes(file)) return `<a href="${docHref(file)}"${t}>${text}</a>`
        return text
      },
    },
  })
  return marked.parse(markdown, { async: false })
}
