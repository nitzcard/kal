import { useEffect, useMemo, useRef, useState } from 'react'
import { uid, useStore } from '../store'
import { useT, type DictKey } from '../lib/i18n'
import { AiError, type AiErrorCode, estimateFood, fileToImage, hasKey, supportsImages, type AiImage } from '../lib/ai'
import { searchFoods } from '../lib/foods'
import { searchOff, type OffProduct } from '../lib/off'
import { MEALS, type EstimatedItem, type FoodEntry, type FoodSource, type Macros, type Meal } from '../types'
import { Icon } from '../components/ui'
import { NumberField } from '../components/Field'
import { SegmentedTabs } from '../components/Segmented'
import { Chips } from '../components/Chips'
import EntryForm from './EntryForm'

type Mode = 'ai' | 'search' | 'manual' | 'recent'

interface Per100 extends Macros {
  key: string
  name: string
  brand?: string
  serving: number
  source: FoodSource
}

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
  const [mode, setMode] = useState<Mode>('ai')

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
    onDone()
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
      <SegmentedTabs
        label={t('addMethod')}
        value={mode}
        onChange={setMode}
        tabs={[
          {
            value: 'ai',
            label: t('tabAi'),
            content: <AiTab onAdd={(items) => add(items.map((i) => ({ ...i, source: 'ai' })))} />,
          },
          { value: 'search', label: t('tabSearch'), content: <SearchTab onAdd={(i) => add([i])} /> },
          { value: 'recent', label: t('tabRecent'), content: <RecentTab onAdd={(i) => add([i])} /> },
          {
            value: 'manual',
            label: t('tabManual'),
            content: <EntryForm onSave={(d) => add([{ ...d, source: 'manual' }])} />,
          },
        ]}
      />
    </div>
  )
}

const round1 = (v: number) => Math.round(v * 10) / 10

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

function AiTab({ onAdd }: { onAdd: (items: EstimatedItem[]) => void }) {
  const { t, n } = useT()
  const settings = useStore((s) => s.settings)
  const [text, setText] = useState('')
  const [image, setImage] = useState<(AiImage & { preview: string }) | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [items, setItems] = useState<(EstimatedItem & { on: boolean })[] | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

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

  const selected = items?.filter((i) => i.on) ?? []
  const selTotal = selected.reduce((s, i) => s + i.kcal, 0)

  return (
    <div className="tab-body">
      {!hasKey(settings) && <p className="notice">{t('aiNoKey')}</p>}
      <textarea
        dir={text ? 'auto' : undefined}
        rows={3}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={t('aiPlaceholder')}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void run()
        }}
      />
      {image && (
        <div className="photo-preview">
          <img src={image.preview} alt="" />
          <button className="icon-btn small" onClick={() => setImage(null)} aria-label={t('aiRemovePhoto')}>
            <Icon name="close" size={16} />
          </button>
        </div>
      )}
      <div className="row">
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onChange={(e) => {
            const input = e.currentTarget
            const f = input.files?.[0]
            input.value = ''
            if (!f) return
            setError('')
            fileToImage(f).then(setImage, showError)
          }}
        />
        <button
          className="btn soft"
          onClick={() => fileRef.current?.click()}
          disabled={!canPhoto}
          title={canPhoto ? '' : t('aiPhotoUnsupported')}
        >
          <Icon name="camera" size={18} /> {t('aiPhoto')}
        </button>
        <span className="muted small grow">{t('aiUsing', { provider: providerName })}</span>
        <button className="btn primary" onClick={run} disabled={busy || (!text.trim() && !image)}>
          <Icon name="spark" size={18} /> {busy ? t('aiEstimating') : t('aiEstimate')}
        </button>
      </div>
      {!canPhoto && <p className="muted small">{t('aiPhotoUnsupported')}</p>}
      <p className="muted small">{t('aiHint')}</p>
      {error && <p className="error">{error}</p>}

      {items && items.length > 0 && (
        <>
          <ul className="estimates">
            {items.map((it, i) => (
              <li key={i} className={it.on ? '' : 'off'}>
                <div className="est-head">
                  <input
                    type="checkbox"
                    checked={it.on}
                    onChange={(e) => patch(i, { on: e.target.checked })}
                    aria-label={it.name}
                  />
                  <input
                    dir={it.name ? 'auto' : undefined}
                    className="est-name"
                    aria-label={t('name')}
                    value={it.name}
                    onChange={(e) => patch(i, { name: e.target.value })}
                  />
                  <input
                    dir={it.amount ? 'auto' : undefined}
                    className="est-amount"
                    aria-label={t('amount')}
                    value={it.amount}
                    onChange={(e) => patch(i, { amount: e.target.value })}
                  />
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
          <button className="btn primary block" disabled={!selected.length} onClick={() => onAdd(selected)}>
            {t('aiAddSelected', { n: selected.length })} · {n(selTotal)} {t('kcal')}
          </button>
        </>
      )}
    </div>
  )
}

/* ---------------- Search ---------------- */

function SearchTab({ onAdd }: { onAdd: (i: Macros & { name: string; amount: string; source: FoodSource }) => void }) {
  const { t, lang } = useT()
  const [q, setQ] = useState('')
  const [online, setOnline] = useState<OffProduct[] | null>(null)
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
      })),
    [q, lang],
  )

  // Cancel an in-flight search when the sheet closes.
  useEffect(() => () => abort.current?.abort(), [])

  const runOnline = async () => {
    if (!q.trim()) return
    abort.current?.abort()
    const ctrl = new AbortController()
    abort.current = ctrl
    setBusy(true)
    setError('')
    try {
      const rows = await searchOff(q, lang, ctrl.signal)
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

  if (picked) return <PortionPicker food={picked} onBack={() => setPicked(null)} onAdd={onAdd} />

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
      <form
        className="search-row"
        onSubmit={(e) => {
          e.preventDefault()
          void runOnline()
        }}
      >
        <div className="input-wrap grow">
          <input
            type="search"
            dir={q ? 'auto' : undefined}
            value={q}
            onChange={(e) => {
              setQ(e.target.value)
              setOnline(null)
            }}
            placeholder={t('searchPlaceholder')}
            autoFocus
            enterKeyHint="search"
          />
        </div>
        <button className="btn primary" type="submit" disabled={!q.trim() || busy} aria-label={t('searchOnline')}>
          <Icon name="search" size={18} />
        </button>
      </form>
      {local.length > 0 && <ResultList title={t('builtIn')} rows={local} onPick={setPicked} />}
      {q.trim() && online === null && !busy && (
        <button className="btn soft block" onClick={runOnline}>
          {t('searchOnline')}
        </button>
      )}
      {busy && <p className="muted">{t('searching')}</p>}
      {error && <p className="error">{error}</p>}
      {online !== null &&
        (onlineRows.length ? (
          <ResultList title={t('online')} rows={onlineRows} onPick={setPicked} />
        ) : (
          <p className="muted">{t('noResults')}</p>
        ))}
    </div>
  )
}

function ResultList({ title, rows, onPick }: { title: string; rows: Per100[]; onPick: (r: Per100) => void }) {
  const { t, n } = useT()
  return (
    <div>
      <h4 className="list-title">{title}</h4>
      <ul className="results">
        {rows.map((r) => (
          <li key={r.key}>
            <button className="entry" onClick={() => onPick(r)}>
              <span className="entry-main">
                <span className="entry-name">{r.name}</span>
                <span className="muted small">
                  {r.brand ? `${r.brand} · ` : ''}
                  {n(r.kcal)} {t('kcal')} {t('per100')}
                </span>
              </span>
              <Icon name="plus" size={18} />
            </button>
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
  const { t, n } = useT()
  const [grams, setGrams] = useState<number | ''>(food.serving)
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
      <button className="link" onClick={onBack}>
        <Icon name="prev" size={16} /> {t('tabSearch')}
      </button>
      <h3>{food.name}</h3>
      {food.brand && <p className="muted">{food.brand}</p>}
      <Chips
        label={t('grams')}
        value={grams === '' ? null : String(grams)}
        onChange={(g) => setGrams(Number(g))}
        options={[...new Set([food.serving, 50, 100, 150, 200])].map((g) => ({
          value: String(g),
          label: `${n(g)} ${t('g')}`,
        }))}
      />
      <NumberField label={t('grams')} value={grams} onChange={setGrams} suffix={t('g')} />
      <div className="portion-summary">
        <div>
          <strong className="big num">{n(m.kcal)}</strong> <span className="muted">{t('kcal')}</span>
        </div>
        <div className="muted small num">
          {t('protein')} {n(m.protein, 1)} · {t('fiber')} {n(m.fiber, 1)} · {t('carbs')} {n(m.carbs, 1)} · {t('fat')}{' '}
          {n(m.fat, 1)}
        </div>
      </div>
      <button
        className="btn primary block"
        disabled={!grams}
        onClick={() => onAdd({ ...m, name: food.name, amount: `${n(Number(grams))} ${t('g')}`, source: food.source })}
      >
        {t('add')}
      </button>
    </div>
  )
}

/* ---------------- Recent ---------------- */

function RecentTab({ onAdd }: { onAdd: (i: Macros & { name: string; amount?: string; source: FoodSource }) => void }) {
  const { t, n } = useT()
  const entries = useStore((s) => s.entries)
  const recent = useMemo(() => {
    const seen = new Map<string, FoodEntry & { count: number }>()
    for (const e of entries.toSorted((a, b) => b.createdAt - a.createdAt)) {
      const k = `${e.name.toLowerCase()}|${e.amount ?? ''}|${e.kcal}`
      const ex = seen.get(k)
      if (ex) ex.count++
      else seen.set(k, { ...e, count: 1 })
    }
    return [...seen.values()].slice(0, 40)
  }, [entries])

  if (!recent.length) return <p className="muted tab-body">{t('recentEmpty')}</p>
  return (
    <ul className="results tab-body">
      {recent.map((e) => (
        <li key={e.id}>
          <button
            className="entry"
            onClick={() =>
              onAdd({
                name: e.name,
                amount: e.amount,
                kcal: e.kcal,
                protein: e.protein,
                carbs: e.carbs,
                fat: e.fat,
                fiber: e.fiber,
                source: e.source,
              })
            }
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
          </button>
        </li>
      ))}
    </ul>
  )
}
