import { useEffect, useState } from 'react'
import s from './Docs.module.css'
import { Link } from 'react-aria-components'
import { docPaths, loadDoc, renderDoc } from '../lib/docs'
import { useT } from '../lib/i18n'
import { PageTitle } from '../components/PageTitle'

/** Hidden: no tab leads here. `#/docs` lists the project's Markdown files, `#/docs/<path>` reads one. */
export default function Docs({ path }: { path: string }) {
  const { t } = useT()
  const [loaded, setLoaded] = useState<{ path: string; html: string } | null>(null)
  const html = loaded?.path === path ? loaded.html : ''

  useEffect(() => {
    let current = true
    loadDoc(path)
      ?.then((md) => current && setLoaded({ path, html: renderDoc(md, path) }))
      .catch(() => current && setLoaded({ path, html: '' }))
    return () => {
      current = false
    }
  }, [path])

  if (!path || !docPaths.includes(path)) {
    return (
      <section className="page">
        <PageTitle>{t('docsTitle')}</PageTitle>
        <ul className={s.list}>
          {docPaths.map((p) => (
            <li key={p}>
              <Link href={`#/docs/${encodeURI(p)}`}>{p}</Link>
            </li>
          ))}
        </ul>
      </section>
    )
  }
  return (
    <section className="page">
      <PageTitle>{path}</PageTitle>
      <Link href="#/docs">← {t('docsTitle')}</Link>
      {/* Our own Markdown files, bundled with the app: not user input. */}
      <article className={s.docs} dir="ltr" dangerouslySetInnerHTML={{ __html: html }} />
    </section>
  )
}
