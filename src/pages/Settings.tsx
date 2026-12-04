import { useMemo, useRef, useState } from 'react'
import { DEFAULT_MODELS, useStore } from '../store'
import { BACKUP_APP, BACKUP_VERSION, parseBackup, profileSchema, weightEntrySchema } from '../schema'
import { useT, type DictKey } from '../lib/i18n'
import { todayKey } from '../lib/date'
import { ageFromBirthYear, computeTargets, latestWeight } from '../lib/tdee'
import { DEFAULT_PROTEIN_PER_KG, defaultFiber, type Activity, type Goal, type Profile, type Provider } from '../types'
import { NumberField } from '../components/Field'
import { Segmented } from '../components/Segmented'
import { toast } from '../lib/toast'
import { oneOf } from '../lib/guards'

const MIN_AGE = 10

const ACTIVITIES: Activity[] = ['sedentary', 'light', 'moderate', 'active', 'very']
const GOALS: Goal[] = ['lose', 'maintain', 'gain']
const PROVIDERS: Provider[] = ['free', 'anthropic', 'openai', 'gemini']
const CLAUDE_MODELS = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5']

const defaultProfile = (): Profile => ({
  sex: 'male',
  birthYear: new Date().getFullYear() - 30,
  heightCm: 175,
  activity: 'light',
  goal: 'lose',
  rate: 0.5,
  tdeeMode: 'formula',
})

export default function SettingsPage() {
  const { t, n } = useT()
  const settings = useStore((s) => s.settings)
  const setSettings = useStore((s) => s.setSettings)
  const storedProfile = useStore((s) => s.profile)
  const setProfile = useStore((s) => s.setProfile)
  const weights = useStore((s) => s.weights)
  const entries = useStore((s) => s.entries)
  const setWeight = useStore((s) => s.setWeight)
  const importData = useStore((s) => s.importData)
  const resetData = useStore((s) => s.resetData)
  const user = useStore((s) => s.user)
  const signOut = useStore((s) => s.signOut)

  const [p, setP] = useState<Profile>(storedProfile ?? defaultProfile())
  const [firstWeight, setFirstWeight] = useState<number | ''>('')
  const [savedAt, setSavedAt] = useState(0)
  const fileRef = useRef<HTMLInputElement>(null)
  const current = latestWeight(weights)

  const preview = useMemo(() => {
    const ws = current || !firstWeight ? weights : [...weights, { date: todayKey(), kg: firstWeight }]
    return computeTargets(p, entries, ws, todayKey())
  }, [p, entries, weights, current, firstWeight])

  const upd = <K extends keyof Profile>(k: K, v: Profile[K]) => setP((x) => ({ ...x, [k]: v }))
  // Same schema as storage, so the form can never save a profile that would be dropped on reload.
  const parsedProfile = useMemo(() => {
    const r = profileSchema.safeParse(p)
    return r.success && ageFromBirthYear(r.data.birthYear) >= MIN_AGE ? r.data : null
  }, [p])
  const firstWeightOk = !!current || weightEntrySchema.safeParse({ date: todayKey(), kg: Number(firstWeight) }).success
  const valid = !!parsedProfile && firstWeightOk

  const save = () => {
    if (!valid || !parsedProfile) return
    if (!current && firstWeight) setWeight(todayKey(), firstWeight)
    setProfile(parsedProfile)
    setSavedAt(Date.now())
  }

  const exportData = () => {
    const s = useStore.getState()
    const blob = new Blob(
      [
        JSON.stringify(
          {
            app: BACKUP_APP,
            version: BACKUP_VERSION,
            exportedAt: new Date().toISOString(),
            entries: s.entries,
            weights: s.weights,
            profile: s.profile,
          },
          null,
          2,
        ),
      ],
      {
        type: 'application/json',
      },
    )
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `calorie-diary-${todayKey()}.json`
    a.click()
    // Revoking synchronously can cancel the download in some browsers (Safari).
    setTimeout(() => URL.revokeObjectURL(a.href), 60_000)
  }

  const onImport = async (file: File) => {
    try {
      const d = parseBackup(JSON.parse(await file.text()))
      if (
        !confirm(
          t('importConfirm', {
            e: t('countEntries', { n: d.entries.length }),
            w: t('countWeighIns', { n: d.weights.length }),
          }),
        )
      )
        return
      importData(d)
      setP(d.profile ?? defaultProfile())
      toast(d.dropped ? t('importPartial', { n: d.dropped }) : t('importDone'))
    } catch {
      toast(t('importFailed'))
    }
  }

  const provider = settings.provider

  return (
    <div className="page">
      <h1 className="page-title">{t('settingsTitle')}</h1>

      <section className="card form">
        <div className="grid2">
          <Segmented
            label={t('language')}
            showLabel
            value={settings.lang}
            onChange={(lang) => setSettings({ lang })}
            options={[
              { value: 'he', label: 'עברית' },
              { value: 'en', label: 'English' },
            ]}
          />
          <Segmented
            label={t('theme')}
            showLabel
            value={settings.theme}
            onChange={(theme) => setSettings({ theme })}
            options={[
              { value: 'system', label: t('themeSystem') },
              { value: 'light', label: t('themeLight') },
              { value: 'dark', label: t('themeDark') },
            ]}
          />
        </div>
      </section>

      <section className="card form">
        <h3>{t('profile')}</h3>
        <Segmented
          label={t('sex')}
          showLabel
          value={p.sex}
          onChange={(v) => upd('sex', v)}
          options={[
            { value: 'male', label: t('male') },
            { value: 'female', label: t('female') },
          ]}
        />
        <div className="grid2">
          <NumberField
            label={t('birthYear')}
            value={p.birthYear}
            onChange={(v) => upd('birthYear', Number(v))}
            integer
          />
          <NumberField label={t('height')} value={p.heightCm} onChange={(v) => upd('heightCm', Number(v))} integer />
        </div>
        {!current && (
          <NumberField
            label={t('firstWeight')}
            value={firstWeight}
            onChange={setFirstWeight}
            step="0.1"
            suffix={t('kg')}
          />
        )}
        <label className="field">
          <span>{t('activity')}</span>
          <select
            value={p.activity}
            onChange={(e) => {
              const a = oneOf(ACTIVITIES, e.target.value)
              if (a) upd('activity', a)
            }}
          >
            {ACTIVITIES.map((a) => (
              <option key={a} value={a}>
                {t(`act_${a}` as DictKey)}
              </option>
            ))}
          </select>
        </label>
        <Segmented
          label={t('goal')}
          showLabel
          value={p.goal}
          onChange={(v) => upd('goal', v)}
          options={GOALS.map((g) => ({ value: g, label: t(`goal_${g}` as DictKey) }))}
        />
        <div className="grid2">
          {p.goal !== 'maintain' && (
            <NumberField label={t('rate')} value={p.rate} onChange={(v) => upd('rate', Number(v))} step="0.05" />
          )}
          <NumberField
            label={t('targetWeight')}
            value={p.targetWeightKg}
            onChange={(v) => upd('targetWeightKg', v === '' ? undefined : v)}
            step="0.1"
          />
        </div>
        <NumberField
          label={t('proteinMin')}
          value={p.proteinPerKg}
          onChange={(v) => upd('proteinPerKg', v === '' ? undefined : v)}
          suffix={t('gPerKg')}
          placeholder={String(DEFAULT_PROTEIN_PER_KG)}
        />
        <span className="muted small hint">{t('proteinMinHint', { d: DEFAULT_PROTEIN_PER_KG })}</span>
        <NumberField
          label={t('fiberMin')}
          value={p.fiberMin}
          onChange={(v) => upd('fiberMin', v === '' ? undefined : v)}
          suffix={t('g')}
          placeholder={String(defaultFiber(p.sex, ageFromBirthYear(p.birthYear)))}
        />
        <span className="muted small hint">
          {t('fiberMinHint', { d: defaultFiber(p.sex, ageFromBirthYear(p.birthYear)) })}
        </span>
        <Segmented
          label={t('tdeeBasis')}
          showLabel
          value={p.tdeeMode ?? 'formula'}
          onChange={(v) => upd('tdeeMode', v)}
          options={[
            { value: 'formula', label: t('tdeeModeFormula') },
            { value: 'measured', label: t('tdeeModeMeasured') },
          ]}
        />
        <span className="muted small hint">
          {preview.adaptive
            ? t('measuredAvailable', {
                v: n(preview.adaptive.tdee),
                c: Math.round(preview.adaptive.confidence * 100),
                f: n(preview.formula ?? 0),
              })
            : t('measuredNotYet')}
        </span>
        <NumberField
          label={t('customCalories')}
          value={p.customCalories}
          onChange={(v) => upd('customCalories', v === '' ? undefined : v)}
          step="10"
          suffix={t('kcal')}
          placeholder={t('customCaloriesHint')}
        />

        <div className="preview">
          <span className="muted">{t('targetsPreview')}</span>
          <strong className="big num">
            {n(preview.kcal)} {t('kcal')}
          </strong>
          <span className="muted small num">
            {t('proteinMinShort')} {n(preview.protein)} {t('g')} · {t('fiberMinShort')} {n(preview.fiber)} {t('g')} ·{' '}
            {t('tdee')} {n(preview.tdee)}
          </span>
          {preview.floored && <span className="error small">{t('flooredWarning')}</span>}
        </div>
        <div className="row-end">
          {savedAt > 0 && <span className="muted small">{t('saved')} ✓</span>}
          <button className="btn primary" onClick={save} disabled={!valid}>
            {t('save')}
          </button>
        </div>
      </section>

      <section className="card form">
        <h3>{t('ai')}</h3>
        <label className="field">
          <span>{t('provider')}</span>
          <select
            value={provider}
            onChange={(e) => {
              const pv = oneOf(PROVIDERS, e.target.value)
              if (pv) setSettings({ provider: pv })
            }}
          >
            {PROVIDERS.map((pv) => (
              <option key={pv} value={pv}>
                {t(`prov_${pv}` as DictKey)}
              </option>
            ))}
          </select>
        </label>
        {provider === 'free' ? (
          <p className="muted small">{t('freeNote')}</p>
        ) : (
          <>
            <label className="field">
              <span>{t('apiKey')}</span>
              <input
                type="password"
                autoComplete="off"
                spellCheck={false}
                dir="ltr"
                value={settings.keys[provider]}
                onChange={(e) => setSettings({ keys: { ...settings.keys, [provider]: e.target.value.trim() } })}
                placeholder={provider === 'anthropic' ? 'sk-ant-…' : provider === 'openai' ? 'sk-…' : 'AIza…'}
              />
            </label>
            <label className="field">
              <span>{t('model')}</span>
              {provider === 'anthropic' ? (
                <select
                  value={settings.models.anthropic}
                  onChange={(e) => setSettings({ models: { ...settings.models, anthropic: e.target.value } })}
                >
                  {CLAUDE_MODELS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  dir="ltr"
                  value={settings.models[provider]}
                  placeholder={DEFAULT_MODELS[provider]}
                  onChange={(e) => setSettings({ models: { ...settings.models, [provider]: e.target.value } })}
                />
              )}
            </label>
            <p className="muted small">{t('keyNote')}</p>
          </>
        )}
      </section>

      {user && (
        <section className="card form">
          <h3>{t('account')}</h3>
          <div className="row wrap">
            <p className="muted small" dir="auto">
              {t('signedInAs', { email: user })}
            </p>
            <button className="btn soft small" onClick={() => void signOut()}>
              {t('signOut')}
            </button>
          </div>
        </section>
      )}

      <section className="card form">
        <h3>{t('data')}</h3>
        <p className="muted small">
          {entries.length} {t('entries')} · {weights.length} {t('weightTitle').toLowerCase()}
        </p>
        <div className="row wrap">
          <button className="btn soft" onClick={exportData}>
            {t('export')}
          </button>
          <button className="btn soft" onClick={() => fileRef.current?.click()}>
            {t('import')}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) void onImport(f)
              e.target.value = ''
            }}
          />
          <button
            className="btn danger-ghost"
            onClick={() => {
              if (confirm(t('resetConfirm'))) {
                resetData()
                setP(defaultProfile())
              }
            }}
          >
            {t('reset')}
          </button>
        </div>
      </section>
    </div>
  )
}
