import { DEFAULT_MODELS, useStore } from '../store'
import { useT, type DictKey } from '../lib/i18n'
import type { Provider } from '../types'
import { TextField } from './Field'
import { Select } from './Select'

const PROVIDERS: Provider[] = ['free', 'anthropic', 'openai', 'gemini', 'vercel']
const CLAUDE_MODELS = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5']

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
          {provider === 'anthropic' ? (
            <Select
              label={t('model')}
              value={settings.models.anthropic}
              onChange={(m) => setSettings({ models: { ...settings.models, anthropic: m } })}
              options={CLAUDE_MODELS.map((m) => ({ value: m, label: m }))}
            />
          ) : (
            <TextField
              label={t('model')}
              ltr
              value={settings.models[provider]}
              placeholder={DEFAULT_MODELS[provider]}
              onChange={(v) => setSettings({ models: { ...settings.models, [provider]: v } })}
            />
          )}
          <p className="muted small">{t('keyNote')}</p>
        </>
      )}
    </>
  )
}
