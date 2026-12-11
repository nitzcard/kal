import type { ReactNode } from 'react'
import { createContext, useCallback, useContext, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { uid, useStore } from '../store'
import { useT, type DictKey } from '../lib/i18n'
import { InfoTip } from '../components/InfoTip'
import { aiErrorMessage } from '../lib/aiErrors'
import { estimateFood, fileToImage, hasKey, supportsImages, type AiImage } from '../lib/ai'
import { builtIn, matchesFood, searchFoods } from '../lib/foods'
import { MAX_PACKAGE_G } from '../lib/guards'
import { toast } from '../lib/toast'
import { foodHistory, gramsIn, historyKey, type HiddenHistory, type HistoryFood } from '../lib/history'
import { searchOff, type OffProduct } from '../lib/off'
import { fetchPageFood } from '../lib/api'
import { isLink, offBarcode, type PageFood } from '../lib/pageFood'
import { portionsTzameret, searchTzameret, type TzFood, type TzPortion } from '../lib/tzameret'
import {
  MEALS,
  type EstimatedItem,
  type FoodEntry,
  type FoodSource,
  type Macros,
  type Meal,
  type SavedFood,
} from '../types'
import { Icon } from '../components/ui'
import { NumberField, SearchField, TextField } from '../components/Field'
import { Button } from '../components/Button'
import { Checkbox } from '../components/Checkbox'
import { FileTrigger } from 'react-aria-components'
import { SegmentedTabs } from '../components/Segmented'
import { Chips } from '../components/Chips'
import EntryForm, { EditEntryForm } from './EntryForm'
import { Sheet } from '../components/Sheet'
import { BarcodeScanner } from '../components/BarcodeScanner'
import { canScan } from '../lib/barcode'

type Mode = 'search' | 'ai' | 'manual'

interface Per100 extends Macros {
  key: string
  name: string
  brand?: string
  barcode?: string
  serving: number
  source: FoodSource
  /** Named portions (1 egg, 1 tbsp…) offered beside grams; the first is chosen to start with. */
  portions?: TzPortion[]
  /** Tzameret food code: its portions are fetched when the food is picked. */
  tzCode?: string
}

/** The sheet stays open after adding, so several foods can be logged in a row: the input clears and a bar confirms. */
export default function AddFood({
  date,
  initialMeal,
  onDone,
}: {
  date: string
  initialMeal: Meal
  /** Closes the sheet: the Finish button at the bottom. */
  onDone?: () => void
}) {
  const { t, n } = useT()
  const addEntries = useStore((s) => s.addEntries)
  const updateEntry = useStore((s) => s.updateEntry)
  const [meal, setMeal] = useState<Meal>(initialMeal)
  const [mode, setMode] = useState<Mode>('search')
  const deleteEntry = useStore((s) => s.deleteEntry)
  /** What was added while the sheet has been open, across all meals. */
  const [added, setAdded] = useState<FoodEntry[]>([])
  /** The added food whose edit sheet is open. */
  const [editing, setEditing] = useState<FoodEntry | null>(null)
  const [aiCount, setAiCount] = useState(0)
  const [manualCount, setManualCount] = useState(0)
  /** Only the open meal's additions are shown: switching tabs never mixes them. */
  const mine = useMemo(() => added.filter((e) => e.meal === meal), [added, meal])
  /** How many of each food were added to this meal: the bar and the food's own row show "×2". */
  const counts = useMemo(() => {
    const m = new Map<string, number>()
    for (const e of mine) m.set(e.name, (m.get(e.name) ?? 0) + 1)
    return m
  }, [mine])
  /** Page text handed to Describe when a link had no values the app could read. */
  const [aiText, setAiText] = useState('')

  /** Removes the latest added copy of one food from this meal. */
  const removeOne = useCallback(
    (name: string) => {
      const e = mine.findLast((x) => x.name === name)
      if (!e) return
      deleteEntry(e.id)
      setAdded((a) => a.filter((x) => x.id !== e.id))
    },
    [mine, deleteEntry],
  )
  const removeAdded = (id: string) => {
    deleteEntry(id)
    setAdded((a) => a.filter((x) => x.id !== id))
  }

  const add = (items: (Macros & { name: string; amount?: string; source: FoodSource })[]) => {
    const now = Date.now()
    const list: FoodEntry[] = items.map((i, idx) => ({
      id: uid(),
      date,
      meal,
      name: i.name,
      amount: i.amount,
      kcal: Math.round(i.kcal),
      protein: round1(i.protein),
      carbs: round1(i.carbs),
      fat: round1(i.fat),
      fiber: round1(i.fiber ?? 0),
      source: i.source,
      createdAt: now + idx,
    }))
    addEntries(list)
    setAdded((a) => [...a, ...list])
  }

  // The status line is always there, so screen readers announce what appears in it.
  const addedBar = (
    <div className={mine.length ? 'added-bar' : 'sr-only'}>
      <span className="sr-only" role="status">
        {mine.length
          ? t('addedFood', { name: [...counts].map(([name, k]) => (k > 1 ? `${name} ×${k}` : name)).join(', ') })
          : ''}
      </span>
      {mine.length > 0 && (
        <ul className="added-list">
          {mine.map((e) => (
            <li key={e.id} className="added-row">
              <Button className="added-item" aria-label={`${t('editEntry')}: ${e.name}`} onPress={() => setEditing(e)}>
                <span className="added-name">{e.name}</span>
                {e.amount && <span className="muted small added-amount">{e.amount}</span>}
                <span className="added-kcal num">{n(e.kcal)}</span>
                <Icon name="pencil" size={14} />
              </Button>
              <Button
                className="icon-btn small"
                aria-label={t('removeFood', { name: e.name })}
                onPress={() => removeAdded(e.id)}
              >
                <Icon name="close" size={16} />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )

  return (
    <AddedContext.Provider value={removeOne}>
      <div className="add-food">
        <Chips
          label={t('meal')}
          layout="grid"
          value={meal}
          onChange={setMeal}
          options={MEALS.map((m) => ({ value: m, label: t(m) }))}
        />
        {mode !== 'search' && addedBar}
        <SegmentedTabs
          label={t('addMethod')}
          value={mode}
          onChange={setMode}
          tabs={[
            {
              value: 'search',
              icon: 'search',
              label: t('tabSearch'),
              content: (
                <SearchTab
                  meal={meal}
                  counts={counts}
                  onAdd={(i) => add([i])}
                  onDescribe={(text) => {
                    setAiText(text)
                    setAiCount((c) => c + 1)
                    setMode('ai')
                  }}
                  banner={mode === 'search' ? addedBar : null}
                />
              ),
            },
            {
              value: 'ai',
              icon: 'spark',
              label: t('tabAi'),
              content: (
                <AiTab
                  key={aiCount}
                  autoFocus={aiCount > 0}
                  initialText={aiText}
                  onAdd={(items) => {
                    add(items.map((i) => ({ ...i, source: 'ai' })))
                    setAiText('')
                    setAiCount((c) => c + 1)
                  }}
                />
              ),
            },
            {
              value: 'manual',
              icon: 'plus',
              label: t('tabManual'),
              content: (
                <EntryForm
                  key={manualCount}
                  onSave={(d) => {
                    add([{ ...d, source: 'manual' }])
                    setManualCount((c) => c + 1)
                  }}
                />
              ),
            },
          ]}
        />
        {onDone && (
          <Button className="btn primary block add-done" onPress={onDone}>
            {t('done')}
          </Button>
        )}
      </div>
      <Sheet open={editing !== null} onClose={() => setEditing(null)} title={t('editEntry')}>
        {editing && (
          <EditEntryForm
            entry={editing}
            onSave={(patch) => {
              updateEntry(editing.id, patch)
              setAdded((a) => a.map((x) => (x.id === editing.id ? { ...x, ...patch } : x)))
              setEditing(null)
            }}
            onDelete={() => {
              removeAdded(editing.id)
              setEditing(null)
            }}
          />
        )}
      </Sheet>
    </AddedContext.Provider>
  )
}

const AddedContext = createContext<(name: string) => void>(() => {})

const round1 = (v: number) => Math.round(v * 10) / 10

/* ---------------- AI ---------------- */

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))

function AiTab({
  onAdd,
  autoFocus,
  initialText,
}: {
  onAdd: (items: EstimatedItem[]) => void
  autoFocus: boolean
  initialText: string
}) {
  const { t, n } = useT()
  const settings = useStore((s) => s.settings)
  const [text, setText] = useState(initialText)
  const [image, setImage] = useState<(AiImage & { preview: string }) | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [items, setItems] = useState<(EstimatedItem & { on: boolean })[] | null>(null)

  const providerName =
    t(`prov_${settings.provider}` as DictKey)
      .split(' — ')[0]
      ?.split(' (')[0] ?? settings.provider
  const keyed = hasKey(settings)
  const canPhoto = keyed && supportsImages(settings)

  const showError = (e: unknown) => {
    setError(aiErrorMessage(e, t))
  }

  const run = async () => {
    // Ctrl/Cmd+Enter bypasses the disabled button, so guard here too.
    if (busy || (!text.trim() && !image)) return
    setBusy(true)
    setError('')
    try {
      const res = await estimateFood(settings, text, image ?? undefined)
      setItems(res.map((r) => ({ ...r, on: true })))
      if (!res.length) setError(t('noResults'))
    } catch (e) {
      showError(e)
    } finally {
      setBusy(false)
    }
  }

  const patch = (i: number, p: Partial<EstimatedItem & { on: boolean }>) =>
    setItems((list) => list && list.map((x, j) => (j === i ? { ...x, ...p } : x)))

  const foods = useStore((s) => s.foods)
  const saveFood = useStore((s) => s.saveFood)
  const deleteFood = useStore((s) => s.deleteFood)
  const sameName = (name: string) => foods.find((f) => f.name.toLowerCase() === name.trim().toLowerCase())
  /** The saved food holding exactly this estimate, if any. */
  const savedAs = (it: EstimatedItem) => {
    const f = sameName(it.name)
    const keys = ['kcal', 'protein', 'carbs', 'fat', 'fiber', 'grams'] as const
    return f && f.amount === (it.amount || undefined) && keys.every((k) => f[k] === it[k]) ? f : undefined
  }
  const toggleSaved = (it: EstimatedItem) => {
    const saved = savedAs(it)
    if (saved) return deleteFood(saved.id)
    const { name, amount, grams, kcal, protein, carbs, fat, fiber } = it
    // Saving under a name that is already there updates that food.
    const id = sameName(name)?.id ?? uid()
    const macros = { kcal, protein, carbs, fat, fiber }
    saveFood({ id, name: name.trim(), amount: amount || undefined, grams, ...macros, createdAt: Date.now() })
  }

  const selected = items?.filter((i) => i.on) ?? []
  const selTotal = selected.reduce((s, i) => s + i.kcal, 0)

  return (
    <div className="tab-body">
      {!keyed && <p className="notice">{t('aiNoKey')}</p>}
      <TextField
        label={t('aiLabel')}
        hideLabel
        rows={6}
        autoFocus={autoFocus}
        value={text}
        onChange={setText}
        placeholder={t('aiPlaceholder')}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void run()
        }}
      />
      {image && (
        <div className="photo-preview">
          <img src={image.preview} alt="" />
          <Button className="icon-btn small" onPress={() => setImage(null)} aria-label={t('aiRemovePhoto')}>
            <Icon name="close" size={16} />
          </Button>
        </div>
      )}
      <div className="ai-actions">
        {keyed && (
          <FileTrigger
            acceptedFileTypes={['image/*']}
            defaultCamera="environment"
            onSelect={(files) => {
              const file = files?.[0]
              if (!file) return
              setError('')
              fileToImage(file).then(setImage, showError)
            }}
          >
            <Button className="icon-btn boxed" isDisabled={!canPhoto} aria-label={t('aiPhoto')}>
              <Icon name="camera" size={20} />
            </Button>
          </FileTrigger>
        )}
        <Button className="btn primary" onPress={() => void run()} isDisabled={busy || (!text.trim() && !image)}>
          <Icon name="spark" size={18} /> {busy ? t('aiEstimating') : t('aiEstimate')}
        </Button>
        <InfoTip label={t('aiAbout')}>
          <p className="small">{t('aiUsing', { provider: providerName })}</p>
          <p className="small">
            {settings.provider === 'free' ? t('freeNote') : t('aiKeyInfo', { provider: providerName })}
          </p>
          {keyed && !canPhoto && <p className="small">{t('aiPhotoUnsupported')}</p>}
          <p className="muted small">{t('aiHint')}</p>
        </InfoTip>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <p className="sr-only" role="status">
        {busy ? t('aiEstimating') : items?.length ? t('aiEstimated', { n: items.length }) : ''}
      </p>

      {items && items.length > 0 && (
        <>
          <ul className="estimates">
            {items.map((it, i) => (
              <li key={i} className={it.on ? '' : 'off'}>
                <div className="est-head">
                  <Checkbox label={it.name} checked={it.on} onChange={(on) => patch(i, { on })} />
                  <TextField
                    label={t('name')}
                    hideLabel
                    className="est-name"
                    value={it.name}
                    onChange={(name) => patch(i, { name })}
                  />
                  <TextField
                    label={t('amount')}
                    hideLabel
                    className="est-amount"
                    value={it.amount}
                    onChange={(amount) => patch(i, { amount })}
                  />
                  <Button
                    className="icon-btn small"
                    aria-label={t(savedAs(it) ? 'unsaveFood' : 'saveFood')}
                    isDisabled={!it.name.trim()}
                    onPress={() => toggleSaved(it)}
                  >
                    <Icon name="bookmark" size={18} filled={!!savedAs(it)} />
                  </Button>
                </div>
                <div className="grid5">
                  <NumberField compact label={t('kcal')} value={it.kcal} onChange={(v) => patch(i, { kcal: v || 0 })} />
                  <NumberField
                    compact
                    label={t('protein')}
                    value={it.protein}
                    onChange={(v) => patch(i, { protein: v || 0 })}
                  />
                  <NumberField
                    compact
                    label={t('carbs')}
                    value={it.carbs}
                    onChange={(v) => patch(i, { carbs: v || 0 })}
                  />
                  <NumberField compact label={t('fat')} value={it.fat} onChange={(v) => patch(i, { fat: v || 0 })} />
                  <NumberField
                    compact
                    label={t('fiber')}
                    value={it.fiber}
                    onChange={(v) => patch(i, { fiber: v || 0 })}
                  />
                </div>
              </li>
            ))}
          </ul>
          <Button
            className="btn primary block"
            isDisabled={!selected.length}
            onPress={() => {
              onAdd(selected)
            }}
          >
            {t('aiAddSelected', { n: selected.length })} · {n(selTotal)} {t('kcal')}
          </Button>
        </>
      )}
    </div>
  )
}

/* ---------------- Search ---------------- */

const AUTO_SEARCH_MS = 800
const TZ_SEARCH_MS = 400

function SearchTab({
  meal,
  counts,
  onAdd,
  onDescribe,
  banner,
}: {
  meal: Meal
  counts: ReadonlyMap<string, number>
  banner: ReactNode
  onAdd: (i: Macros & { name: string; amount?: string; source: FoodSource }) => void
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
        {local.length > 0 && <ResultList title={t('builtIn')} rows={local} counts={counts} onPick={setPicked} />}
        {tzRows.length > 0 && <ResultList title={t('tzameret')} rows={tzRows} counts={counts} onPick={setPicked} />}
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
            {onlineRows.length > 0 && <ResultList rows={onlineRows} counts={counts} onPick={setPicked} />}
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

/** "×2" on a food's row once it was added more than once while the sheet is open. */
function AddedCount({ n }: { n?: number }) {
  return n && n > 1 ? <span className="added-count num">×{n}</span> : null
}

/** Takes back one copy of a food added while the sheet is open; absent until there is one. */
function RemoveOne({ name, n }: { name: string; n?: number }) {
  const { t } = useT()
  const removeOne = useContext(AddedContext)
  if (!n) return null
  return (
    <Button className="icon-btn small" aria-label={t('removeOne', { name })} onPress={() => removeOne(name)}>
      <Icon name="minus" size={16} />
    </Button>
  )
}

function ResultList({
  title,
  rows,
  counts,
  onPick,
}: {
  title?: string
  rows: Per100[]
  counts: ReadonlyMap<string, number>
  onPick: (r: Per100) => void
}) {
  const { t, n } = useT()
  return (
    <div>
      {title && <h3 className="list-title">{title}</h3>}
      <ul className="results">
        {rows.map((r) => (
          <li key={r.key} className="saved-row">
            <Button className="entry" onPress={() => onPick(r)}>
              <span className="entry-main">
                <span className="entry-name">{r.name}</span>
                <span className="muted small">
                  {r.brand ? `${r.brand} · ` : ''}
                  {n(r.kcal)} {t('kcal')} {t('per100')}
                </span>
              </span>
              <AddedCount n={counts.get(r.name)} />
              <Icon name="plus" size={18} />
            </Button>
            <RemoveOne name={r.name} n={counts.get(r.name)} />
          </li>
        ))}
      </ul>
    </div>
  )
}

/** A pasted link: the server reads the page's nutrition values; an Open Food Facts link goes to its API. */
function LinkResult({
  url,
  counts,
  onPick,
  onAdd,
  onDescribe,
}: {
  url: string
  counts: ReadonlyMap<string, number>
  onPick: (r: Per100) => void
  onAdd: (i: Macros & { name: string; amount?: string; source: FoodSource }) => void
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

/** A page value given per serving with no weight: choose how many servings were eaten. */
function ServingPicker({
  name,
  values,
  unit,
  onBack,
  onAdd,
}: {
  name: string
  values: Macros
  /** What one serving is called when it is not just "1 serving" (a history row's own amount). */
  unit?: string
  onBack: () => void
  onAdd: (i: Macros & { name: string; amount: string; source: FoodSource }) => void
}) {
  const { t, n } = useT()
  const [count, setCount] = useState<number | ''>(1)
  const f = count || 0
  const m = {
    kcal: values.kcal * f,
    protein: values.protein * f,
    carbs: values.carbs * f,
    fat: values.fat * f,
    fiber: (values.fiber ?? 0) * f,
  }
  return (
    <div className="tab-body">
      <Button className="link" onPress={onBack}>
        <Icon name="prev" size={16} /> {t('tabSearch')}
      </Button>
      <h3>{name}</h3>
      <Chips
        label={t('servings')}
        value={count === '' ? null : `s${count}`}
        onChange={(v) => setCount(Number(v.slice(1)))}
        options={[0.5, 1, 1.5, 2, 3].map((c) => ({ value: `s${c}`, label: n(c, Number.isInteger(c) ? 0 : 1) }))}
      />
      <NumberField label={t('servings')} value={count} onChange={setCount} step="0.5" />
      <div className="portion-summary">
        <strong className="big num">{n(m.kcal)}</strong> <span className="muted">{t('kcal')}</span>
      </div>
      <Button
        className="btn primary block"
        isDisabled={!count}
        onPress={() =>
          onAdd({
            ...m,
            name,
            amount:
              count === 1
                ? (unit ?? t('oneServing'))
                : unit
                  ? `${n(Number(count))} × ${unit}`
                  : t('servingsN', { n: n(Number(count)) }),
            source: 'manual',
          })
        }
      >
        {t('add')}
      </Button>
    </div>
  )
}

/** The page's food as a search result, per 100 g; a serving of known weight is scaled to it. */
function pageRow(page: PageFood, url: string): Per100 | null {
  const v = page.nutrition
  if (!v) return null
  const per = v.basis === 'serving' && v.grams ? 100 / v.grams : 1
  return {
    key: `link-${url}`,
    name: page.name || new URL(/^https?:/i.test(url) ? url : `https://${url}`).hostname,
    kcal: v.kcal * per,
    protein: v.protein * per,
    carbs: v.carbs * per,
    fat: v.fat * per,
    fiber: v.fiber * per,
    serving: v.grams ?? 100,
    source: 'manual',
  }
}

/** Saved foods. One with a known weight opens the gram picker; one without is added as it was saved. */
function MyFoods({
  rows,
  counts,
  onPick,
  onAdd,
}: {
  rows: SavedFood[]
  counts: ReadonlyMap<string, number>
  onPick: (r: Per100) => void
  onAdd: (i: Macros & { name: string; amount?: string; source: FoodSource }) => void
}) {
  const { t, n } = useT()
  const saveFood = useStore((s) => s.saveFood)
  const deleteFood = useStore((s) => s.deleteFood)

  const press = (f: SavedFood) => {
    const { id, name, amount, grams, kcal, protein, carbs, fat, fiber = 0 } = f
    if (!grams) return onAdd({ name, amount, kcal, protein, carbs, fat, fiber, source: 'ai' })
    const per = 100 / grams
    onPick({
      key: id,
      name,
      kcal: kcal * per,
      protein: protein * per,
      carbs: carbs * per,
      fat: fat * per,
      fiber: fiber * per,
      serving: grams,
      source: 'ai',
    })
  }

  const remove = (f: SavedFood) => {
    deleteFood(f.id)
    toast(t('foodRemoved', { name: f.name }), { label: t('undo'), run: () => saveFood(f) })
  }

  return (
    <div>
      <h3 className="list-title">{t('myFoods')}</h3>
      <ul className="results">
        {rows.map((f) => (
          <li key={f.id} className="saved-row">
            <Button className="entry" onPress={() => press(f)}>
              <span className="entry-main">
                <span className="entry-name">{f.name}</span>
                <span className="muted small">
                  {f.amount ? `${f.amount} · ` : ''}
                  {n(f.kcal)} {t('kcal')}
                </span>
              </span>
              <AddedCount n={counts.get(f.name)} />
              <Icon name="plus" size={18} />
            </Button>
            <RemoveOne name={f.name} n={counts.get(f.name)} />
            <Button className="icon-btn small" aria-label={`${t('unsaveFood')}: ${f.name}`} onPress={() => remove(f)}>
              <Icon name="trash" size={16} />
            </Button>
          </li>
        ))}
      </ul>
    </div>
  )
}

function PortionPicker({
  food,
  onBack,
  onAdd,
}: {
  food: Per100
  onBack: () => void
  onAdd: (i: Macros & { name: string; amount: string; source: FoodSource }) => void
}) {
  const { t, n, lang } = useT()
  const [portions, setPortions] = useState<TzPortion[]>(food.portions ?? [])
  /** The weight logged the last time this food was eaten. */
  const [last] = useState(() => lastGrams(useStore.getState().entries, food.name))
  /** The named portion chosen, while the grams still match it. */
  const [portion, setPortion] = useState<TzPortion | null>(() => startPortion(food.portions ?? [], last))
  const [grams, setGrams] = useState<number | ''>(last ?? portion?.grams ?? food.serving)
  const touched = useRef(false)
  /** How many of the chosen portion the grams make (2 × 35 g = 2), 0 when they are not a whole number of it. */
  const count = portion && grams ? Math.round((grams / portion.grams) * 100) / 100 : 0
  const unit = portion && count >= 1 && Number.isInteger(count) ? portion : null

  useEffect(() => {
    const ctrl = new AbortController()
    if (food.tzCode)
      void portionsTzameret(food.tzCode, lang, ctrl.signal).then(
        (rows) => {
          if (ctrl.signal.aborted) return
          setPortions(rows)
          // Start on the usual portion unless the person already chose an amount.
          const start = startPortion(rows, last)
          if (start && !touched.current) {
            setPortion(start)
            setGrams(start.grams)
          }
        },
        () => {},
      )
    return () => ctrl.abort()
  }, [food.tzCode, lang, last])

  const chooseGrams = (g: number | '') => {
    touched.current = true
    setGrams(g)
  }
  const f = (grams || 0) / 100
  const m = {
    kcal: food.kcal * f,
    protein: food.protein * f,
    carbs: food.carbs * f,
    fat: food.fat * f,
    fiber: (food.fiber ?? 0) * f,
  }
  return (
    <div className="tab-body">
      <Button className="link" onPress={onBack}>
        <Icon name="prev" size={16} /> {t('tabSearch')}
      </Button>
      <h3>{food.name}</h3>
      {(food.brand || food.barcode) && (
        <p className="muted">{[food.brand, food.barcode].filter(Boolean).join(' · ')}</p>
      )}
      <Chips
        label={t('grams')}
        value={unit ? `p${portions.indexOf(unit)}` : grams === '' ? null : `g${grams}`}
        onChange={(v) => {
          const p = v.startsWith('p') ? portions[Number(v.slice(1))] : undefined
          setPortion(p ?? null)
          chooseGrams(p ? p.grams : Number(v.slice(1)))
        }}
        options={[
          ...portions.map((p, i) => ({ value: `p${i}`, label: `${p.label} · ${n(p.grams)} ${t('g')}` })),
          ...[...new Set([food.serving, 50, 100, 150, 200])]
            .toSorted((a, b) => a - b)
            .map((g) => ({
              value: `g${g}`,
              label: `${n(g)} ${t('g')}`,
            })),
        ]}
      />
      <NumberField label={t('grams')} value={grams} onChange={chooseGrams} suffix={t('g')} />
      <div className="portion-summary">
        <div>
          <strong className="big num">{n(m.kcal)}</strong> <span className="muted">{t('kcal')}</span>
        </div>
        <div className="muted small num">
          {t('protein')} {n(m.protein, 1)} · {t('fiber')} {n(m.fiber, 1)} · {t('carbs')} {n(m.carbs, 1)} · {t('fat')}{' '}
          {n(m.fat, 1)}
        </div>
      </div>
      <Button
        className="btn primary block"
        isDisabled={!grams}
        onPress={() =>
          onAdd({
            ...m,
            name: food.name,
            amount: unit
              ? `${n(count)} ${unit.label} (${n(Number(grams))} ${t('g')})`
              : `${n(Number(grams))} ${t('g')}`,
            source: food.source,
          })
        }
      >
        {t('add')}
      </Button>
    </div>
  )
}

/** The portion to start on: the one weighing what was eaten last time, else a package that is eaten whole, else the first. */
function startPortion(portions: TzPortion[], last?: number) {
  if (last)
    return portions.find((p) => p.grams === last) ?? portions.find((p) => last % p.grams === 0 && p.grams > 2) ?? null
  // The regular package: the middle one of those eaten whole, not the smallest or the biggest.
  const packs = portions.filter((p) => p.pack && p.grams <= MAX_PACKAGE_G).toSorted((a, b) => a.grams - b.grams)
  return packs[Math.floor((packs.length - 1) / 2)] ?? portions[0] ?? null
}

/** The grams in the newest entry of this name; amounts read like "250 g" or "1 tub (250 g)". */
function lastGrams(entries: FoodEntry[], name: string) {
  const newest = entries.filter((e) => e.name === name).toSorted((a, b) => b.createdAt - a.createdAt)[0]
  return gramsIn(newest?.amount)
}

/* ---------------- History ---------------- */

const MAX_HISTORY = 20

/** The history, best guesses for this meal first; the search narrows it. */
function useHistory(q: string, meal: Meal) {
  const entries = useStore((s) => s.entries)
  const [hidden, setHidden] = useState<HiddenHistory>(readHidden)
  const all = useMemo(() => foodHistory(entries, meal, hidden), [entries, meal, hidden])
  const rows = all.filter((e) => matchesFood(e.name, q)).slice(0, MAX_HISTORY)
  /** Hides a row (on this device), or brings it back with `at` 0. */
  const hide = (e: HistoryFood, at = Date.now()) => {
    const next = { ...hidden, [historyKey(e)]: at }
    localStorage.setItem(HIDDEN_KEY, JSON.stringify(next))
    setHidden(next)
  }
  return { rows, hide }
}

const HIDDEN_KEY = 'kal.hiddenHistory'

function readHidden(): HiddenHistory {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? '{}')
    if (!v || typeof v !== 'object') return {}
    return Object.fromEntries(Object.entries(v).filter((kv): kv is [string, number] => typeof kv[1] === 'number'))
  } catch {
    return {}
  }
}

/** A tap logs the food again with the same portion. */
function HistoryList({
  rows,
  counts,
  onPick,
  onCount,
  onAdd,
  onHide,
}: {
  rows: HistoryFood[]
  onHide: (e: HistoryFood, at?: number) => void
  counts: ReadonlyMap<string, number>
  onPick: (r: Per100) => void
  onCount: (e: HistoryFood) => void
  onAdd: (i: Macros & { name: string; amount?: string; source: FoodSource }) => void
}) {
  const { t, n } = useT()
  const remove = (e: HistoryFood) => {
    onHide(e)
    toast(t('foodRemoved', { name: e.name }), { label: t('undo'), run: () => onHide(e, 0) })
  }
  return (
    <div>
      <h3 className="list-title">{t('history')}</h3>
      <ul className="results">
        {rows.map((e) => {
          const grams = gramsIn(e.amount)
          return (
            <li key={e.id} className="saved-row">
              <Button
                className="entry"
                onPress={() => {
                  const { name, amount, kcal, protein, carbs, fat, fiber, source } = e
                  onAdd({ name, amount, kcal, protein, carbs, fat, fiber, source })
                }}
              >
                <span className="entry-main">
                  <span className="entry-name">{e.name}</span>
                  <span className="muted small">
                    {e.amount ? `${e.amount} · ` : ''}
                    {n(e.kcal)} {t('kcal')}
                  </span>
                </span>
                <AddedCount n={counts.get(e.name)} />
                <Icon name="plus" size={18} />
              </Button>
              <RemoveOne name={e.name} n={counts.get(e.name)} />
              {
                <Button
                  className="icon-btn small"
                  aria-label={`${t('setAmount')}: ${e.name}`}
                  onPress={() => {
                    if (!grams) return onCount(e)
                    const per = 100 / grams
                    onPick({
                      key: `h-${e.id}`,
                      name: e.name,
                      kcal: e.kcal * per,
                      protein: e.protein * per,
                      carbs: e.carbs * per,
                      fat: e.fat * per,
                      fiber: (e.fiber ?? 0) * per,
                      serving: grams,
                      source: e.source,
                      tzCode: builtIn(e.name)?.tzCode,
                    })
                  }}
                >
                  <Icon name="pencil" size={16} />
                </Button>
              }
              <Button className="icon-btn small" aria-label={t('removeFromHistory')} onPress={() => remove(e)}>
                <Icon name="trash" size={16} />
              </Button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
