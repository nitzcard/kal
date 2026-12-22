import { useState } from 'react'
import { FileTrigger } from 'react-aria-components'
import { useStore } from '../../store'
import { uid } from '../../lib/uid'
import { useT, type DictKey } from '../../lib/i18n'
import { aiErrorMessage } from '../../lib/aiErrors'
import { hasKey } from '../../lib/ai/core'
import { estimateFood, fileToImage, supportsImages, type AiImage } from '../../lib/ai/estimate'
import type { EstimatedItem } from '../../types'
import { Icon } from '../../components/ui'
import { NumberField, TextField } from '../../components/Field'
import { Button } from '../../components/Button'
import { Checkbox } from '../../components/Checkbox'
import { InfoTip } from '../../components/InfoTip'

/** Describe (or photograph) what was eaten; the AI's estimates can be edited, picked and saved before adding. */
export function AiTab({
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
    if (saved) {
      deleteFood(saved.id)
      return
    }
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

      {busy && (
        <div className="ai-loading" aria-hidden="true">
          <span className="loader" />
        </div>
      )}

      {!busy && items && items.length > 0 && (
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
