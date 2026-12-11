import { useEffect, useState } from 'react'
import { useT } from '../../lib/i18n'
import { searchOff } from '../../lib/off'
import { fetchPageFood } from '../../lib/api'
import { offBarcode, type PageFood } from '../../lib/pageFood'
import { Icon } from '../../components/ui'
import { Button } from '../../components/Button'
import { pageRow, type NewFood, type Per100 } from './food'
import { ServingPicker } from './pickers'
import { AddedCount, ResultList } from './rows'

/** A pasted link: the server reads the page's nutrition values; an Open Food Facts link goes to its API. */
export function LinkResult({
  url,
  counts,
  onPick,
  onAdd,
  onDescribe,
}: {
  url: string
  counts: ReadonlyMap<string, number>
  onPick: (r: Per100) => void
  onAdd: (i: NewFood) => void
  onDescribe: (text: string) => void
}) {
  const { t, n, lang } = useT()
  const [found, setFound] = useState<{ row: Per100 | null; page?: PageFood } | 'busy' | 'failed'>('busy')
  const [counting, setCounting] = useState(false)

  useEffect(() => {
    const ctrl = new AbortController()
    const code = offBarcode(url)
    const load = code
      ? searchOff(code, lang, ctrl.signal).then((rows) => {
          const p = rows[0]
          return { row: p ? { ...p, key: `off-${p.id}`, serving: p.serving ?? 100, source: 'off' as const } : null }
        })
      : fetchPageFood(url).then((page) => ({ row: pageRow(page, url), page }))
    load.then(
      (r) => !ctrl.signal.aborted && setFound(r),
      () => !ctrl.signal.aborted && setFound('failed'),
    )
    return () => ctrl.abort()
  }, [url, lang])

  const row = typeof found === 'object' ? found.row : null
  const page = typeof found === 'object' ? found.page : undefined
  /** Values per serving with no weight given: added as one serving. */
  const asServing = page?.nutrition?.basis === 'serving' && !page.nutrition.grams ? page.nutrition : null
  return (
    <div>
      <h3 className="list-title">
        {t('fromLink')}
        {found === 'busy' && <span className="loader" aria-hidden="true" />}
      </h3>
      <p className={found === 'busy' || !row ? 'muted small' : 'sr-only'} role="status">
        {found === 'busy'
          ? t('linkReading')
          : found === 'failed'
            ? t('linkFailed')
            : row
              ? t('resultsFound', { n: 1 })
              : t('linkNoValues')}
      </p>
      {row && !asServing && <ResultList rows={[row]} counts={counts} onPick={onPick} />}
      {row && asServing && counting && (
        <ServingPicker
          name={row.name}
          values={asServing}
          onBack={() => setCounting(false)}
          onAdd={(i) => {
            onAdd(i)
            setCounting(false)
          }}
        />
      )}
      {row && asServing && !counting && (
        <ul className="results">
          <li>
            <Button className="entry" onPress={() => setCounting(true)}>
              <span className="entry-main">
                <span className="entry-name">{row.name}</span>
                <span className="muted small">
                  {t('oneServing')} · {n(asServing.kcal)} {t('kcal')}
                </span>
              </span>
              <AddedCount n={counts.get(row.name)} />
              <Icon name="plus" size={18} />
            </Button>
          </li>
        </ul>
      )}
      {page && !row && (
        <Button className="btn" onPress={() => onDescribe(`${page.name}\n${page.text}`.trim())}>
          <Icon name="spark" size={18} /> {t('linkDescribe')}
        </Button>
      )}
    </div>
  )
}
