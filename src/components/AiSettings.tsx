import { useEffect, useState } from 'react'
import { DEFAULT_MODELS, useStore } from '../store'
import { listModels } from '../lib/ai/models'
import { useT, type DictKey } from '../lib/i18n'
import type { Provider } from '../types'
import { TextField } from './Field'
import { Select } from './Select'

const PROVIDERS: Provider[] = ['free', 'anthropic', 'openai', 'gemini', 'vercel']

/** The provider's own model list for this key (none while typing, offline or refused: the box stays a text field). */
function useModels(provider: Provider, key: string): string[] {
  const [found, setFound] = useState<{ for: string; models: string[] }>({ for: '', models: [] })
  const id = `${provider}:${key.trim()}`
  useEffect(() => {
    let current = true
    // Wait for the typing to stop before asking the provider.
    const timer = setTimeout(() => {
      void listModels(provider, key).then((models) => {
        if (current) setFound({ for: id, models })
      })
    }, 600)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [provider, key, id])
  return found.for === id ? found.models : []
}

/** Provider, API key and model: shared by Settings and the Ask panel's key button. */
export function AiSettings() {
  const { t } = useT()
  const settings = useStore((s) => s.settings)
  const setSettings = useStore((s) => s.setSettings)
  const provider = settings.provider
  return (
    <>
      <Select
        label={t('provider')}
        value={provider}
        onChange={(pv) => setSettings({ provider: pv })}
        options={PROVIDERS.map((pv) => ({ value: pv, label: t(`prov_${pv}` as DictKey) }))}
      />
      {provider === 'free' ? (
        <p className="muted small">{t('freeNote')}</p>
      ) : (
        <>
          <TextField
            label={t('apiKey')}
            type="password"
            autoComplete="off"
            ltr
            value={settings.keys[provider]}
            onChange={(v) => setSettings({ keys: { ...settings.keys, [provider]: v.trim() } })}
            placeholder={
              provider === 'anthropic'
                ? 'sk-ant-…'
                : provider === 'openai'
                  ? 'sk-…'
                  : provider === 'vercel'
                    ? 'vck_…'
                    : 'AIza…'
            }
          />
          <ModelField provider={provider} />
          <p className="muted small">{t('keyNote')}</p>
        </>
      )}
    </>
  )
}

/** The model: picked from the provider's own list when it can be fetched, typed by hand when it can't. */
function ModelField({ provider }: { provider: Exclude<Provider, 'free'> }) {
  const { t } = useT()
  const settings = useStore((s) => s.settings)
  const setSettings = useStore((s) => s.setSettings)
  const models = useModels(provider, settings.keys[provider])
  const value = settings.models[provider]
  const set = (m: string) => setSettings({ models: { ...settings.models, [provider]: m } })
  if (models.length === 0)
    return <TextField label={t('model')} ltr value={value} placeholder={DEFAULT_MODELS[provider]} onChange={set} />
  const current = value || DEFAULT_MODELS[provider]
  const options = (models.includes(current) ? models : [current, ...models]).map((m) => ({ value: m, label: m }))
  return <Select label={t('model')} value={current} onChange={set} options={options} />
}
