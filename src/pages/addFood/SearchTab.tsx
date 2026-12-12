import type { ReactNode } from 'react'
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { useStore } from '../../store'
import { useT } from '../../lib/i18n'
import { matchesFood, searchFoods } from '../../lib/foods'
import type { HistoryFood } from '../../lib/history'
import { searchOff, type OffProduct } from '../../lib/off'
import { isLink } from '../../lib/pageFood'
import { searchTzameret, type TzFood } from '../../lib/tzameret'
import { canScan } from '../../lib/barcode'
import type { Meal } from '../../types'
import { Icon } from '../../components/ui'
import { SearchField } from '../../components/Field'
import { Button } from '../../components/Button'
import { InfoTip } from '../../components/InfoTip'
import { BarcodeScanner } from '../../components/BarcodeScanner'
import type { NewFood, Per100 } from './food'
import { LinkResult } from './LinkResult'
import { PortionPicker, ServingPicker } from './pickers'
import { HistoryList, MyFoods, ResultList } from './rows'
import { useHistory } from './useHistory'

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))

const AUTO_SEARCH_MS = 800
const TZ_SEARCH_MS = 400

export function SearchTab({
  meal,
  counts,
  onAdd,
  onDescribe,
  banner,
}: {
  meal: Meal
  counts: ReadonlyMap<string, number>
  banner: ReactNode
  onAdd: (i: NewFood) => void
  onDescribe: (text: string) => void
}) {
  const { t, lang } = useT()
  const foods = useStore((s) => s.foods)
  const [q, setQ] = useState('')
  const [online, setOnline] = useState<OffProduct[] | null>(null)
  const [tzFound, setTzFound] = useState<{ term: string; rows: TzFood[]; failed?: boolean }>({ term: '', rows: [] })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [picked, setPicked] = useState<Per100 | null>(null)
  /** A history food without a known weight, being given a number of its portion. */
  const [counted, setCounted] = useState<HistoryFood | null>(null)
  const [scanning, setScanning] = useState(false)
  const abort = useRef<AbortController | null>(null)
  /** The term Open Food Facts was last asked about, so the typing-pause search doesn't ask again. */
  const asked = useRef('')

  const local: Per100[] = useMemo(
    () =>
      searchFoods(q).map((f) => ({
        key: f.id,
        name: lang === 'he' ? f.he : f.en,
        kcal: f.kcal,
        protein: f.protein,
        carbs: f.carbs,
        fat: f.fat,
        fiber: f.fiber,
        serving: f.serving,
        source: 'db',
        tzCode: f.tzCode,
        portions: f.unit && [{ label: f.unit[lang === 'he' ? 1 : 0], grams: f.serving }],
      })),
    [q, lang],
  )

  const mine = foods.filter((f) => matchesFood(f.name, q))
  const history = useHistory(q, meal)

  const reset = (next: string) => {
    abort.current?.abort()
    asked.current = ''
    setQ(next)
    setOnline(null)
    setBusy(false)
    setError('')
  }

  // Tzameret is fast and covers plain and Israeli foods, so it runs on every typing pause; a failure shows a short note.
  const link = isLink(q)
  const tzTerm = picked || link ? '' : q.trim()
  const tz = tzFound.term === tzTerm ? tzFound.rows : []
  const tzFailed = tzFound.term === tzTerm && tzFound.failed === true
  useEffect(() => {
    const ctrl = new AbortController()
    const timer =
      tzTerm.length >= 2
        ? setTimeout(() => {
            searchTzameret(tzTerm, lang, ctrl.signal).then(
              (rows) => !ctrl.signal.aborted && setTzFound({ term: tzTerm, rows }),
              () => !ctrl.signal.aborted && setTzFound({ term: tzTerm, rows: [], failed: true }),
            )
          }, TZ_SEARCH_MS)
        : undefined
    return () => {
      clearTimeout(timer)
      ctrl.abort()
    }
  }, [tzTerm, lang])

  // Cancel an in-flight search when the sheet closes.
  useEffect(() => () => abort.current?.abort(), [])

  /** Open Food Facts, on every typing pause and on Enter; the other sources answer on their own. */
  const runOnline = async (term = q.trim()) => {
    if (!term) return
    abort.current?.abort()
    const ctrl = new AbortController()
    abort.current = ctrl
    asked.current = term
    setBusy(true)
    setError('')
    try {
      const rows = await searchOff(term, lang, ctrl.signal)
      if (!ctrl.signal.aborted) setOnline(rows)
    } catch (e) {
      if (ctrl.signal.aborted) return
      const timedOut = e instanceof DOMException && (e.name === 'TimeoutError' || e.name === 'AbortError')
      setError(timedOut || e instanceof TypeError ? t('errorOffline') : t('errorGeneric', { msg: errorText(e) }))
    } finally {
      // Only the latest search owns the spinner; a superseded one must not clear it.
      if (abort.current === ctrl) setBusy(false)
    }
  }

  // Open Food Facts is searched once typing pauses. A barcode waits until it is long enough.
  const term = q.trim()
  const auto = !picked && !link && term.length >= 2 && !/^\d{1,7}$/.test(term)
  const pending = auto ? term : ''
  const searchPaused = useEffectEvent(() => asked.current !== q.trim() && void runOnline())
  useEffect(() => {
    const timer = pending ? setTimeout(searchPaused, AUTO_SEARCH_MS) : undefined
    return () => clearTimeout(timer)
  }, [pending])

  /** Logs a food and clears the search for the next one. */
  const addNow = (i: NewFood) => {
    onAdd(i)
    reset('')
  }

  if (counted)
    return (
      <ServingPicker
        name={counted.name}
        values={counted}
        unit={counted.amount}
        onBack={() => setCounted(null)}
        onAdd={(i) => {
          onAdd({ ...i, source: counted.source })
          setCounted(null)
          reset('')
        }}
      />
    )
  if (picked)
    return (
      <PortionPicker
        food={picked}
        onBack={() => setPicked(null)}
        onAdd={(i) => {
          onAdd(i)
          setPicked(null)
          reset('')
        }}
      />
    )

  const tzRows: Per100[] = tz.map((f) => ({ ...f, key: `tz-${f.id}`, serving: 100, source: 'db', tzCode: f.id }))

  const onlineRows: Per100[] = (online ?? []).map((p) => ({
    key: `off-${p.id}`,
    name: p.name,
    brand: p.brand,
    barcode: p.barcode,
    kcal: p.kcal,
    protein: p.protein,
    carbs: p.carbs,
    fat: p.fat,
    fiber: p.fiber,
    serving: p.serving ?? 100,
    source: 'off',
  }))

  return (
    <div className="tab-body">
      <div className="search-row">
        <SearchField
          label={t('searchLabel')}
          value={q}
          onChange={reset}
          onSubmit={() => void runOnline()}
          placeholder={t('searchPlaceholder')}
        />
        {!q.trim() && canScan() && (
          <Button className="icon-btn" onPress={() => setScanning(true)} aria-label={t('scan')}>
            <Icon name="barcode" />
          </Button>
        )}
        {q.trim() && (
          <InfoTip label={t('searchAbout')}>
            <p className="small">{t('searchInfoOrder')}</p>
            <p className="small">{t('searchInfoOnline')}</p>
            <p className="small">{t('searchInfoLink')}</p>
            <p className="muted small">{t('searchInfoTrust')}</p>
          </InfoTip>
        )}
      </div>
      <BarcodeScanner
        open={scanning}
        onClose={() => setScanning(false)}
        onCode={(code) => {
          setScanning(false)
          reset(code)
          void runOnline(code)
        }}
      />
      {banner}
      <div className="food-list">
        {link && (
          <LinkResult
            key={term}
            url={term}
            counts={counts}
            onPick={setPicked}
            onAdd={(i) => {
              onAdd(i)
              reset('')
            }}
            onDescribe={onDescribe}
          />
        )}
        {history.rows.length > 0 && (
          <HistoryList
            rows={history.rows}
            onHide={history.hide}
            counts={counts}
            onPick={setPicked}
            onCount={setCounted}
            onAdd={(i) => {
              onAdd(i)
              reset('')
            }}
          />
        )}
        {mine.length > 0 && (
          <MyFoods
            rows={mine}
            counts={counts}
            onPick={setPicked}
            onAdd={(i) => {
              onAdd(i)
              reset('')
            }}
          />
        )}
        {local.length > 0 && (
          <ResultList title={t('builtIn')} rows={local} counts={counts} onPick={setPicked} onAdd={addNow} />
        )}
        {tzRows.length > 0 && (
          <ResultList title={t('tzameret')} rows={tzRows} counts={counts} onPick={setPicked} onAdd={addNow} />
        )}
        {tzFailed && <p className="muted small">{t('tzameretFailed')}</p>}
        {/* An empty Open Food Facts answer hides the section: the other sources already show what was found. */}
        {(busy || error || onlineRows.length > 0) && (
          <div>
            <h3 className="list-title">
              {t('online')}
              {busy && <span className="loader" aria-hidden="true" />}
            </h3>
            <p className={busy ? 'muted small' : 'sr-only'} role="status">
              {busy
                ? t('searching', { src: t('online') })
                : onlineRows.length
                  ? t('resultsFound', { n: onlineRows.length })
                  : ''}
            </p>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            {onlineRows.length > 0 && (
              <ResultList rows={onlineRows} counts={counts} onPick={setPicked} onAdd={addNow} />
            )}
          </div>
        )}
        {auto &&
          !busy &&
          !error &&
          online !== null &&
          tzFound.term === tzTerm &&
          !history.rows.length &&
          !mine.length &&
          !local.length &&
          !tzRows.length &&
          !onlineRows.length && <p className="muted small">{t('noResults')}</p>}
      </div>
    </div>
  )
}
