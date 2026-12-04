import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { uid, useStore } from '../store'
import { useT, type DictKey } from '../lib/i18n'
import { InfoTip } from '../components/InfoTip'
import { AiError, type AiErrorCode, estimateFood, fileToImage, hasKey, supportsImages, type AiImage } from '../lib/ai'
import { matchesFood, searchFoods } from '../lib/foods'
import { MAX_PACKAGE_G } from '../lib/guards'
import { toast } from '../lib/toast'
import { usualFoods } from '../lib/usual'
import { searchOff, type OffProduct } from '../lib/off'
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
import EntryForm from './EntryForm'

type Mode = 'search' | 'ai' | 'manual'

interface Per100 extends Macros {
  key: string
  name: string
  brand?: string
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
  onDone: () => void
}) {
  const { t } = useT()
  const addEntries = useStore((s) => s.addEntries)
  const [meal, setMeal] = useState<Meal>(initialMeal)
  const [mode, setMode] = useState<Mode>('search')
  const deleteEntry = useStore((s) => s.deleteEntry)
  /** What was added while the sheet has been open, one batch per tap, so the last one can be undone. */
  const [batches, setBatches] = useState<FoodEntry[][]>([])
  const [aiCount, setAiCount] = useState(0)
  const [manualCount, setManualCount] = useState(0)
  const last = batches.at(-1)
  const addedText = last ? t('addedFood', { name: last.map((e) => e.name).join(', ') }) : ''

  const undo = () => {
    last?.forEach((e) => deleteEntry(e.id))
    setBatches((b) => b.slice(0, -1))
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
    setBatches((b) => [...b, list])
  }

  return (
    <div className="add-food">
      <Chips
        label={t('meal')}
        layout="grid"
        value={meal}
        onChange={setMeal}
        options={MEALS.map((m) => ({ value: m, label: t(m) }))}
      />
      {/* Not on Search, which lists the history itself. */}
      {mode === 'ai' && <UsualFoods meal={meal} onAdd={(i) => add([i])} />}
      <SegmentedTabs
        label={t('addMethod')}
        value={mode}
        onChange={setMode}
        tabs={[
          { value: 'search', label: t('tabSearch'), content: <SearchTab onAdd={(i) => add([i])} /> },
          {
            value: 'ai',
            label: t('tabAi'),
            content: (
              <AiTab
                key={aiCount}
                autoFocus={aiCount > 0}
                onAdd={(items) => {
                  add(items.map((i) => ({ ...i, source: 'ai' })))
                  setAiCount((c) => c + 1)
                }}
              />
            ),
          },
          {
            value: 'manual',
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
      {/* The status line is always there, so screen readers announce what appears in it. */}
      <div className={last ? 'added-bar' : 'sr-only'}>
        <span className="added-text" role="status">
          {addedText}
        </span>
        {last && (
          <>
            <Button className="link" onPress={undo}>
              {t('undo')}
            </Button>
            <Button className="btn primary" onPress={onDone}>
              {t('done')}
            </Button>
          </>
        )}
      </div>
    </div>
  )
}

const round1 = (v: number) => Math.round(v * 10) / 10

/* ---------------- Usual foods ---------------- */

/** One-tap tags for what this person usually eats, each with its portion. */
function UsualFoods({
  meal,
  onAdd,
}: {
  meal: Meal
  onAdd: (i: Macros & { name: string; amount?: string; source: FoodSource }) => void
}) {
  const { t, n } = useT()
  const foods = useStore((s) => s.foods)
  // The history as it was when the sheet opened, so tags don't move under the thumb while adding.
  const [entries] = useState(() => useStore.getState().entries)
  const usual = useMemo(() => usualFoods(entries, foods, meal), [entries, foods, meal])
  if (!usual.length) return null
  return (
    <div className="usual" role="group" aria-label={t('usualFoods')}>
      {usual.map(({ key, ...food }) => (
        <Button key={key} className="usual-tag" onPress={() => onAdd(food)}>
          <span>{food.name}</span>
          <span className="muted small">
            {food.amount ? `${food.amount} · ` : ''}
            {n(food.kcal)} {t('kcal')}
          </span>
        </Button>
      ))}
    </div>
  )
}

/* ---------------- AI ---------------- */

const ERROR_KEYS: Partial<Record<AiErrorCode, DictKey>> = {
  key: 'errorKey',
  nokey: 'aiNoKey',
  rate: 'errorRate',
  freeRate: 'errorFreeRate',
  refusal: 'errorRefusal',
  parse: 'errorParse',
  timeout: 'errorTimeout',
  image: 'errorImage',
}

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))

function AiTab({ onAdd, autoFocus }: { onAdd: (items: EstimatedItem[]) => void; autoFocus: boolean }) {
  const { t, n } = useT()
  const settings = useStore((s) => s.settings)
  const [text, setText] = useState('')
  const [image, setImage] = useState<(AiImage & { preview: string }) | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [items, setItems] = useState<(EstimatedItem & { on: boolean })[] | null>(null)

  const providerName =
    t(`prov_${settings.provider}` as DictKey)
      .split(' — ')[0]
      ?.split(' (')[0] ?? settings.provider
  const canPhoto = supportsImages(settings)

  const showError = (e: unknown) => {
    const key = e instanceof AiError ? ERROR_KEYS[e.code] : undefined
    setError(key ? t(key) : t('errorGeneric', { msg: errorText(e) }))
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
      {!hasKey(settings) && <p className="notice">{t('aiNoKey')}</p>}
      <TextField
        label={t('aiLabel')}
        hideLabel
        rows={3}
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
      <div className="row">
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
          <Button className="btn soft" isDisabled={!canPhoto}>
            <Icon name="camera" size={18} /> {t('aiPhoto')}
          </Button>
        </FileTrigger>
        <span className="row grow">
          <span className="muted small">{t('aiUsing', { provider: providerName })}</span>
          <InfoTip label={t('aiAbout')}>
            <p className="small">
              {settings.provider === 'free' ? t('freeNote') : t('aiKeyInfo', { provider: providerName })}
            </p>
            {!canPhoto && <p className="small">{t('aiPhotoUnsupported')}</p>}
            <p className="muted small">{t('aiHint')}</p>
          </InfoTip>
        </span>
        <Button className="btn primary" onPress={() => void run()} isDisabled={busy || (!text.trim() && !image)}>
          <Icon name="spark" size={18} /> {busy ? t('aiEstimating') : t('aiEstimate')}
        </Button>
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

function SearchTab({ onAdd }: { onAdd: (i: Macros & { name: string; amount?: string; source: FoodSource }) => void }) {
  const { t, lang } = useT()
  const foods = useStore((s) => s.foods)
  const [q, setQ] = useState('')
  const [online, setOnline] = useState<OffProduct[] | null>(null)
  const [tzFound, setTzFound] = useState<{ term: string; rows: TzFood[] }>({ term: '', rows: [] })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [picked, setPicked] = useState<Per100 | null>(null)
  const abort = useRef<AbortController | null>(null)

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
        portions: f.unit && [{ label: f.unit[lang === 'he' ? 1 : 0], grams: f.serving }],
      })),
    [q, lang],
  )

  const mine = foods.filter((f) => matchesFood(f.name, q))
  const history = useHistory(q)

  const reset = (next: string) => {
    abort.current?.abort()
    setQ(next)
    setOnline(null)
    setBusy(false)
    setError('')
  }

  // Tzameret is fast and covers plain and Israeli foods, so it runs on every typing pause; failures stay silent.
  const tzTerm = picked ? '' : q.trim()
  const tz = tzFound.term === tzTerm ? tzFound.rows : []
  useEffect(() => {
    const ctrl = new AbortController()
    const timer =
      tzTerm.length >= 2
        ? setTimeout(() => {
            searchTzameret(tzTerm, lang, ctrl.signal).then(
              (rows) => !ctrl.signal.aborted && setTzFound({ term: tzTerm, rows }),
              () => {},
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

  /** The search button and Enter: Tzameret (unless it already answered for this term) and Open Food Facts together. */
  const runOnline = async () => {
    const term = q.trim()
    if (!term) return
    abort.current?.abort()
    const ctrl = new AbortController()
    abort.current = ctrl
    setBusy(true)
    setError('')
    if (tzFound.term !== term)
      searchTzameret(term, lang, ctrl.signal).then(
        (rows) => !ctrl.signal.aborted && setTzFound({ term, rows }),
        () => {},
      )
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

  // Nothing built in or in Tzameret matches: search Open Food Facts once typing pauses. A barcode waits until it is long enough.
  const term = q.trim()
  const auto =
    !picked &&
    term.length >= 2 &&
    !/^\d{1,7}$/.test(term) &&
    history.length === 0 &&
    mine.length === 0 &&
    local.length === 0 &&
    tz.length === 0
  const pending = auto ? term : ''
  const searchPaused = useEffectEvent(() => void runOnline())
  useEffect(() => {
    const timer = pending ? setTimeout(searchPaused, AUTO_SEARCH_MS) : undefined
    return () => clearTimeout(timer)
  }, [pending])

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
        <Button
          className="btn primary"
          onPress={() => void runOnline()}
          isDisabled={!q.trim() || busy}
          aria-label={t('tabSearch')}
        >
          <Icon name="search" size={18} />
        </Button>
      </div>
      {history.length > 0 && (
        <HistoryList
          rows={history}
          onAdd={(i) => {
            onAdd(i)
            reset('')
          }}
        />
      )}
      {mine.length > 0 && (
        <MyFoods
          rows={mine}
          onPick={setPicked}
          onAdd={(i) => {
            onAdd(i)
            reset('')
          }}
        />
      )}
      {local.length > 0 && <ResultList title={t('builtIn')} rows={local} onPick={setPicked} />}
      {tzRows.length > 0 && <ResultList title={t('tzameret')} rows={tzRows} onPick={setPicked} />}
      <p className={busy || (online && !onlineRows.length) ? 'muted' : 'sr-only'} role="status">
        {busy
          ? t('searching')
          : online === null
            ? ''
            : onlineRows.length
              ? t('resultsFound', { n: onlineRows.length })
              : t('noResults')}
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {onlineRows.length > 0 && <ResultList title={t('online')} rows={onlineRows} onPick={setPicked} />}
    </div>
  )
}

function ResultList({ title, rows, onPick }: { title: string; rows: Per100[]; onPick: (r: Per100) => void }) {
  const { t, n } = useT()
  return (
    <div>
      <h3 className="list-title">{title}</h3>
      <ul className="results">
        {rows.map((r) => (
          <li key={r.key}>
            <Button className="entry" onPress={() => onPick(r)}>
              <span className="entry-main">
                <span className="entry-name">{r.name}</span>
                <span className="muted small">
                  {r.brand ? `${r.brand} · ` : ''}
                  {n(r.kcal)} {t('kcal')} {t('per100')}
                </span>
              </span>
              <Icon name="plus" size={18} />
            </Button>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Saved foods. One with a known weight opens the gram picker; one without is added as it was saved. */
function MyFoods({
  rows,
  onPick,
  onAdd,
}: {
  rows: SavedFood[]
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
              <Icon name="plus" size={18} />
            </Button>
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
  const unit = portion && portion.grams === grams ? portion : null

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
      {food.brand && <p className="muted">{food.brand}</p>}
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
          ...[...new Set([food.serving, 50, 100, 150, 200])].map((g) => ({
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
            amount: unit ? `1 ${unit.label} (${n(unit.grams)} ${t('g')})` : `${n(Number(grams))} ${t('g')}`,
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
  if (last) return portions.find((p) => p.grams === last) ?? null
  return portions.find((p) => p.pack && p.grams <= MAX_PACKAGE_G) ?? portions[0] ?? null
}

/** The grams in the newest entry of this name; amounts read like "250 g" or "1 tub (250 g)". */
function lastGrams(entries: FoodEntry[], name: string) {
  const newest = entries.filter((e) => e.name === name).toSorted((a, b) => b.createdAt - a.createdAt)[0]
  const found = newest?.amount?.match(/([\d.,]+) ?(?:g|ג׳|גרם)\)?$/)?.[1]
  return Number(found?.replaceAll(',', '')) || undefined
}

/* ---------------- History ---------------- */

const MAX_HISTORY = 20

/** What was logged before, newest first, one row per name and portion; the search narrows it. */
function useHistory(q: string) {
  const entries = useStore((s) => s.entries)
  const all = useMemo(() => {
    const seen = new Map<string, FoodEntry & { count: number }>()
    for (const e of entries.toSorted((a, b) => b.createdAt - a.createdAt)) {
      const k = `${e.name.toLowerCase()}|${e.amount ?? ''}|${e.kcal}`
      const ex = seen.get(k)
      if (ex) ex.count++
      else seen.set(k, { ...e, count: 1 })
    }
    return [...seen.values()]
  }, [entries])
  return all.filter((e) => matchesFood(e.name, q)).slice(0, MAX_HISTORY)
}

/** A tap logs the food again with the same portion. */
function HistoryList({
  rows,
  onAdd,
}: {
  rows: (FoodEntry & { count: number })[]
  onAdd: (i: Macros & { name: string; amount?: string; source: FoodSource }) => void
}) {
  const { t, n } = useT()
  return (
    <div>
      <h3 className="list-title">{t('history')}</h3>
      <ul className="results">
        {rows.map((e) => (
          <li key={e.id}>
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
                  {e.count > 1 ? ` · ×${e.count}` : ''}
                </span>
              </span>
              <Icon name="plus" size={18} />
            </Button>
          </li>
        ))}
      </ul>
    </div>
  )
}
