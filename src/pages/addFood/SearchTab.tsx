import type { ReactNode } from 'react'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { useStore } from '../../store'
import { useT } from '../../lib/i18n'
import { historyKey, matchesFood } from '../../lib/history'
import { searchOff, type OffProduct } from '../../lib/off'
import { isLink } from '../../lib/pageFood'
import { searchTzameret, type TzFood } from '../../lib/tzameret'
import { canScan } from '../../lib/barcode'
import { fetchHebrewName } from '../../lib/api'
import { Chips } from '../../components/Chips'
import { amountSearch, countsPieces } from '../../lib/amountQuery'
import type { Meal } from '../../types'
import { Icon } from '../../components/ui'
import { SearchField } from '../../components/Field'
import { Button } from '../../components/Button'
import { InfoTip } from '../../components/InfoTip'
import { BarcodeScanner } from '../../components/BarcodeScanner'
import { amountStep, type AmountStep, type NewFood, type Per100 } from './food'
import { LinkResult } from './LinkResult'
import { HistoryList, MyFoods, ResultList } from './rows'
import { useHistory } from './useHistory'

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))

const AUTO_SEARCH_MS = 800
const TZ_SEARCH_MS = 400

export function SearchTab({
  meal,
  counts,
  onAdd,
  onStep,
  onDescribe,
  banner,
}: {
  meal: Meal
  counts: ReadonlyMap<string, number>
  banner: ReactNode
  onAdd: (i: NewFood) => void
  /** Opens the amount page, on the amount typed before the food ("2 כפות") when there is one. */
  onStep: (step: AmountStep) => void
  onDescribe: (text: string) => void
}) {
  const { t, lang } = useT()
  const foods = useStore((s) => s.foods)
  const [q, setQ] = useState('')
  const [online, setOnline] = useState<OffProduct[] | null>(null)
  const [tzFound, setTzFound] = useState<{ term: string; rows: TzFood[]; failed?: boolean }>({ term: '', rows: [] })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [scanning, setScanning] = useState(false)
  const abort = useRef<AbortController | null>(null)
  /** The term Open Food Facts was last asked about, so the typing-pause search doesn't ask again. */
  const asked = useRef('')

  // "2 כפות טחינה": the food is searched alone, and the amount page starts on the amount.
  const [choice, setChoice] = useState<'piece' | 'g' | null>(null)
  const { term: food, want, selectable } = amountSearch(q, choice)
  const pick = (f: Per100) => onStep(want ? { food: f, want } : { food: f })
  /** A logged or saved food: to its amount page, in its own unit, on the typed amount. */
  const open = (f: NewFood & { id?: string }) => onStep(amountStep(f, want))

  const mine = foods.filter((f) => matchesFood(f.name, food))
  const history = useHistory(food, meal)

  const reset = (next: string) => {
    // Changing only the quantity keeps the same search term. The debounce won't fire again.
    if (amountSearch(next, null).term.trim() === food.trim() && isLink(next) === isLink(q)) {
      setQ(next)
      return
    }
    abort.current?.abort()
    asked.current = ''
    setChoice(null)
    setQ(next)
    setOnline(null)
    setBusy(false)
    setError('')
  }

  // Tzameret is fast and covers plain and Israeli foods, so it runs on every typing pause; a failure shows a short note.
  const link = isLink(q)
  const tzTerm = link ? '' : food.trim()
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

  /** The product's Hebrew name and brand from the server, when Open Food Facts has it only in English. */
  const inHebrew = async (p: OffProduct): Promise<OffProduct> => {
    if (/\p{Script=Hebrew}/u.test(p.name)) return p
    const he = await fetchHebrewName(p.name, p.brand)
    return he ? { ...p, ...he } : p
  }

  /** Open Food Facts, on every typing pause and on Enter; the other sources answer on their own. */
  const runOnline = async (term = food.trim()) => {
    if (!term) return
    abort.current?.abort()
    const ctrl = new AbortController()
    abort.current = ctrl
    asked.current = term
    setBusy(true)
    setError('')
    try {
      let rows = await searchOff(term, lang, ctrl.signal)
      // Open Food Facts often lists an Israeli product only in English: a barcode in Hebrew gets its Hebrew name.
      if (lang === 'he' && /^\d{8,14}$/.test(term)) rows = await Promise.all(rows.map(inHebrew))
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
  const term = food.trim()
  const auto = !link && term.length >= 2 && !/^\d{1,7}$/.test(term)
  const pending = auto ? term : ''
  const searchPaused = useEffectEvent(() => asked.current !== food.trim() && void runOnline())
  useEffect(() => {
    const timer = pending ? setTimeout(searchPaused, AUTO_SEARCH_MS) : undefined
    return () => clearTimeout(timer)
  }, [pending])

  const tzRows: Per100[] = tz.map((f) => ({
    ...f,
    key: `tz-${f.id}`,
    serving: 100,
    servingUnknown: true,
    source: 'db',
    tzCode: f.id,
  }))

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
    ...(p.serving ? {} : { servingUnknown: true as const }),
    source: 'off',
  }))

  // One row per food: a name already shown (history first, then my foods, Tzameret, online) is left out of
  // later sources, so the same food never shows twice, once by weight and once by count.
  const shown = new Set<string>()
  const once = <T extends { name: string }>(rows: T[]) =>
    rows.filter((r) => {
      const k = historyKey(r)
      if (shown.has(k)) return false
      shown.add(k)
      return true
    })
  const historyRows = once(history.rows)
  const mineRows = once(mine)
  const tzShown = once(tzRows)
  const onlineShown = once(onlineRows)

  return (
    <div className="tab-body">
      <div className="search-row">
        <SearchField
          label={t('searchLabel')}
          value={q}
          onChange={reset}
          onSubmit={() => {
            if (!link) void runOnline()
          }}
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
        {selectable && want && (
          <Chips<'piece' | 'g'>
            label={t('amount')}
            value={countsPieces(want) ? 'piece' : 'g'}
            onChange={setChoice}
            options={[
              { value: 'piece', label: t('searchPieces', { n: want.count }) },
              { value: 'g', label: t('searchGrams', { n: want.count }) },
            ]}
          />
        )}
        {link && (
          <LinkResult
            key={q.trim()}
            url={q.trim()}
            counts={counts}
            onPick={(f) => onStep({ food: f })}
            onAdd={(i) => {
              onAdd(i)
              reset('')
            }}
            onDescribe={onDescribe}
          />
        )}
        {historyRows.length > 0 && (
          <HistoryList
            rows={historyRows}
            onHide={history.hide}
            counts={counts}
            confirm={!!want}
            onOpen={open}
            onAdd={(i) => {
              onAdd(i)
              reset('')
            }}
          />
        )}
        {mineRows.length > 0 && (
          <MyFoods
            rows={mineRows}
            counts={counts}
            confirm={!!want}
            onOpen={open}
            onAdd={(i) => {
              onAdd(i)
              reset('')
            }}
          />
        )}
        {tzShown.length > 0 && <ResultList title={t('tzameret')} rows={tzShown} counts={counts} onPick={pick} />}
        {tzFailed && <p className="muted small">{t('tzameretFailed')}</p>}
        {/* An empty Open Food Facts answer hides the section: the other sources already show what was found. */}
        {(busy || error || onlineShown.length > 0) && (
          <div>
            <h3 className="list-title">
              {t('online')}
              {busy && <span className="loader" aria-hidden="true" />}
            </h3>
            <p className={busy ? 'muted small' : 'sr-only'} role="status">
              {busy
                ? t('searching', { src: t('online') })
                : onlineShown.length
                  ? t('resultsFound', { n: onlineShown.length })
                  : ''}
            </p>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            {onlineShown.length > 0 && <ResultList rows={onlineShown} counts={counts} onPick={pick} />}
          </div>
        )}
        {auto &&
          !busy &&
          !error &&
          online !== null &&
          tzFound.term === tzTerm &&
          !historyRows.length &&
          !mineRows.length &&
          !tzShown.length &&
          !onlineShown.length && <p className="muted small">{t('noResults')}</p>}
      </div>
    </div>
  )
}
