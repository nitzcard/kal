import type { ReactNode } from 'react'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { useStore } from '../../store'
import { useT } from '../../lib/i18n'
import { historyKey, matchesFood } from '../../lib/history'
import { searchOff, type OffProduct } from '../../lib/off'
import { isLink } from '../../lib/pageFood'
import { portionsTzameret, searchTzameret, type TzFood } from '../../lib/tzameret'
import { canScan } from '../../lib/barcode'
import { fetchHebrewName } from '../../lib/api'
import { Chips } from '../../components/Chips'
import { amountSearch, countsPieces } from '../../lib/amountQuery'
import type { Meal } from '../../types'
import { SearchField } from '../../components/Field'
import { InfoTip } from '../../components/InfoTip'
import { BarcodeScanner } from '../../components/BarcodeScanner'
import { scalePortion } from '../../lib/macros'
import { amountStep, lastGrams, portionAmount, startPortion, type AmountStep, type NewFood, type Per100 } from './food'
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
  const { t, n, lang } = useT()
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
  const results = useRef<HTMLDivElement>(null)
  const shortcut = useRef<{ ctrl: AbortController; meal: Meal; lang: string } | null>(null)
  const cancelShortcut = () => {
    shortcut.current?.ctrl.abort()
    shortcut.current = null
  }

  // "2 כפות טחינה": the food is searched alone, and the amount page starts on the amount.
  const [choice, setChoice] = useState<'piece' | 'g' | null>(null)
  const { term: food, want, selectable } = amountSearch(q, choice)
  const pick = (f: Per100) => {
    cancelShortcut()
    onStep(want ? { food: f, want } : { food: f })
  }
  /** A logged or saved food: to its amount page, in its own unit, on the typed amount. */
  const open = (f: NewFood & { id?: string }) => {
    cancelShortcut()
    onStep(amountStep(f, want))
  }

  const mine = foods.filter((f) => matchesFood(f.name, food))
  const history = useHistory(food, meal)

  const reset = (next: string) => {
    cancelShortcut()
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
  const term = food.trim()
  const tzTerm = link ? '' : term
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
  useEffect(
    () => () => {
      abort.current?.abort()
      shortcut.current?.ctrl.abort()
      shortcut.current = null
    },
    [],
  )
  useEffect(() => {
    const pending = shortcut.current
    if (pending && (pending.meal !== meal || pending.lang !== lang)) {
      pending.ctrl.abort()
      shortcut.current = null
    }
  }, [meal, lang])

  /** The product's Hebrew name and brand from the server, when Open Food Facts has it only in English. */
  const inHebrew = async (p: OffProduct): Promise<OffProduct> => {
    if (/\p{Script=Hebrew}/u.test(p.name)) return p
    const he = await fetchHebrewName(p.name, p.brand)
    return he ? { ...p, ...he } : p
  }

  /** Open Food Facts, on every typing pause and on Enter; the other sources answer on their own. */
  const runOnline = async (query = food.trim()) => {
    if (!query) return
    abort.current?.abort()
    const ctrl = new AbortController()
    abort.current = ctrl
    asked.current = query
    setBusy(true)
    setError('')
    try {
      let rows = await searchOff(query, lang, ctrl.signal)
      // Open Food Facts often lists an Israeli product only in English: a barcode in Hebrew gets its Hebrew name.
      if (lang === 'he' && /^\d{8,14}$/.test(query)) rows = await Promise.all(rows.map(inHebrew))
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
  const firstGroup = historyRows.length ? 'history' : mineRows.length ? 'mine' : tzShown.length ? 'tz' : 'online'

  const addAndClear = (item: NewFood) => {
    onAdd(item)
    reset('')
  }

  const submit = async () => {
    if (link || !term || shortcut.current) return
    if (firstGroup === 'history' || firstGroup === 'mine') {
      results.current?.querySelector<HTMLButtonElement>('[data-first-result] > :first-child > .entry')?.click()
      return
    }
    const first = (firstGroup === 'tz' ? tzShown : onlineShown)[0]
    if (!first) {
      if (!busy) void runOnline()
      return
    }
    if (want) {
      pick(first)
      return
    }
    const last = lastGrams(useStore.getState().entries, first.name)
    let portions = first.portions ?? []
    if (first.tzCode) {
      const ctrl = new AbortController()
      shortcut.current = { ctrl, meal, lang }
      portions = await portionsTzameret(first.tzCode, lang, ctrl.signal).catch(() => portions)
      if (ctrl.signal.aborted) return
      shortcut.current = null
    }
    const portion = startPortion(portions, last)
    const grams = last ?? portion?.grams ?? first.serving
    addAndClear({
      ...scalePortion(first, grams / 100),
      name: first.name,
      amount: portionAmount(grams, portion, n, t('g')),
      source: first.source,
    })
  }

  return (
    <div className="tab-body">
      <div className="search-row">
        <SearchField
          onScan={canScan() ? () => setScanning(true) : undefined}
          label={t('searchLabel')}
          value={q}
          onChange={reset}
          onSubmit={() => void submit()}
          placeholder={t('searchPlaceholder')}
        />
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
      <div className="food-list" ref={results}>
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
            onAdd={addAndClear}
            onDescribe={onDescribe}
          />
        )}
        {historyRows.length > 0 && (
          <HistoryList
            rows={historyRows}
            isFirstGroup={!!term && firstGroup === 'history'}
            onHide={history.hide}
            counts={counts}
            confirm={!!want}
            want={want}
            onOpen={open}
            onAdd={addAndClear}
          />
        )}
        {mineRows.length > 0 && (
          <MyFoods
            rows={mineRows}
            isFirstGroup={!!term && firstGroup === 'mine'}
            counts={counts}
            confirm={!!want}
            want={want}
            onOpen={open}
            onAdd={addAndClear}
          />
        )}
        {tzShown.length > 0 && (
          <ResultList
            title={t('tzameret')}
            rows={tzShown}
            isFirstGroup={firstGroup === 'tz'}
            counts={counts}
            onPick={pick}
            want={want}
          />
        )}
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
            {onlineShown.length > 0 && (
              <ResultList
                rows={onlineShown}
                isFirstGroup={firstGroup === 'online'}
                counts={counts}
                onPick={pick}
                want={want}
              />
            )}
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
