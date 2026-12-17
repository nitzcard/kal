import { useEffect, useState, type MouseEvent } from 'react'
import s from './Docs.module.css'
import { Link } from 'react-aria-components'
import { docFile, docHref, docPaths, loadDoc, renderDoc } from '../lib/docs'
import { navigate } from '../lib/route'
import { useT } from '../lib/i18n'
import { PageTitle } from '../components/PageTitle'

/** A plain click on a link to another doc opens it in the app, like a react-aria Link, instead of reloading. */
function stayInApp(e: MouseEvent) {
  const a = e.target instanceof Element ? e.target.closest('a') : null
  const href = a?.getAttribute('href')
  if (!href?.startsWith('/docs') || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
  e.preventDefault()
  navigate(href)
}

/** No tab leads here; Settings links to it beside the version line. `/docs` lists the project's Markdown files, `/docs/<name>` reads one. */
export default function Docs({ path: name }: { path: string }) {
  const { t } = useT()
  const path = docFile(name)
  const [loaded, setLoaded] = useState<{ path: string; html: string } | null>(null)
  const html = path && loaded?.path === path ? loaded.html : ''

  useEffect(() => {
    let current = true
    if (path)
      loadDoc(path)
        ?.then((md) => current && setLoaded({ path, html: renderDoc(md, path) }))
        .catch(() => current && setLoaded({ path, html: '' }))
    return () => {
      current = false
    }
  }, [path])

  if (!path) {
    return (
      <section className="page">
        <PageTitle>{t('docsTitle')}</PageTitle>
        <ul className={s.list}>
          {docPaths.map((p) => (
            <li key={p}>
              <Link href={docHref(p)}>{p}</Link>
            </li>
          ))}
        </ul>
      </section>
    )
  }
  return (
    <section className="page">
      <PageTitle>{path}</PageTitle>
      <Link href="/docs">← {t('docsTitle')}</Link>
      {/* Our own Markdown files, bundled with the app: not user input. */}
      <article
        className={`${s.docs} selectable`}
        dir="ltr"
        onClick={stayInApp}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </section>
  )
}
