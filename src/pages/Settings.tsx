import { useMemo, useState } from 'react'
import { DEFAULT_MODELS, useStore } from '../store'
import { BACKUP_APP, BACKUP_VERSION, parseBackup, profileSchema, weightEntrySchema } from '../schema'
import { useT, type DictKey } from '../lib/i18n'
import { formatDateTime, todayKey } from '../lib/date'
import { ageFromBirthYear, computeTargets, latestWeight } from '../lib/tdee'
import { DEFAULT_PROTEIN_PER_KG, defaultFiber, type Activity, type Goal, type Profile, type Provider } from '../types'
import { NumberField, TextField } from '../components/Field'
import { Button } from '../components/Button'
import { ConfirmDialog, type Question } from '../components/ConfirmDialog'
import { PageTitle } from '../components/PageTitle'
import { Select } from '../components/Select'
import { FileTrigger } from 'react-aria-components'
import { Segmented } from '../components/Segmented'
import { toast } from '../lib/toast'
import { useInstall } from '../lib/install'
import { Sheet } from '../components/Sheet'
import { api } from '../lib/api'
import { McpConnect } from '../components/McpConnect'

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
  const { installed, install } = useInstall()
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
  const [question, setQuestion] = useState<Question | null>(null)
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  const [feedback, setFeedback] = useState('')
  const [sending, setSending] = useState(false)
  const current = latestWeight(weights)

  const sendFeedback = async () => {
    if (!feedback.trim() || sending) return
    setSending(true)
    try {
      await api('POST', '/api/feedback', { message: feedback })
      setFeedback('')
      setFeedbackOpen(false)
      toast(t('feedbackThanks'))
    } catch {
      toast(t('feedbackFailed'))
    } finally {
      setSending(false)
    }
  }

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
            foods: s.foods,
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
      setQuestion({
        title: t('import'),
        message: t('importConfirm', {
          e: t('countEntries', { n: d.entries.length }),
          w: t('countWeighIns', { n: d.weights.length }),
        }),
        action: t('importAction'),
        run: () => {
          importData(d)
          setP(d.profile ?? defaultProfile())
          toast(d.dropped ? t('importPartial', { n: d.dropped }) : t('importDone'))
        },
      })
    } catch {
      toast(t('importFailed'))
    }
  }

  const provider = settings.provider

  return (
    <div className="page">
      <PageTitle>{t('settingsTitle')}</PageTitle>

      <section className="card form">
        <h2>{t('profile')}</h2>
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
        <Select
          label={t('activity')}
          value={p.activity}
          onChange={(a) => upd('activity', a)}
          options={ACTIVITIES.map((a) => ({ value: a, label: t(`act_${a}` as DictKey) }))}
        />
        <Segmented
          label={t('goal')}
          showLabel
          value={p.goal}
          onChange={(v) => upd('goal', v)}
          options={GOALS.map((g) => ({ value: g, label: t(`goal_${g}` as DictKey) }))}
        />
        {p.goal !== 'maintain' && (
          <div className="grid2">
            <NumberField label={t('rate')} value={p.rate} onChange={(v) => upd('rate', Number(v))} step="0.05" />
            <NumberField
              label={t('targetWeight')}
              value={p.targetWeightKg}
              onChange={(v) => upd('targetWeightKg', v === '' ? undefined : v)}
              step="0.1"
            />
          </div>
        )}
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
          placeholder={String(defaultFiber(preview.tdee))}
        />
        <span className="muted small hint">{t('fiberMinHint', { d: defaultFiber(preview.tdee) })}</span>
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
          <span className="error small" role="status">
            {preview.floored ? t('flooredWarning') : ''}
          </span>
        </div>
        <div className="row-end">
          <span className="muted small" role="status">
            {savedAt > 0 ? `${t('saved')} ✓` : ''}
          </span>
          <Button className="btn primary" onPress={save} isDisabled={!valid}>
            {t('save')}
          </Button>
        </div>
      </section>

      <section className="card form">
        <h2 className="sr-only">{t('appearance')}</h2>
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
        <h2>{t('ai')}</h2>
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
              placeholder={provider === 'anthropic' ? 'sk-ant-…' : provider === 'openai' ? 'sk-…' : 'AIza…'}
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
      </section>

      <section className="card form">
        <h2>{t('data')}</h2>
        <p className="muted small">
          {entries.length} {t('entries')} · {weights.length} {t('weightTitle').toLowerCase()}
        </p>
        <div className="row wrap">
          <Button className="btn soft" onPress={exportData}>
            {t('export')}
          </Button>
          <FileTrigger
            acceptedFileTypes={['application/json', '.json']}
            onSelect={(files) => {
              const file = files?.[0]
              if (file) void onImport(file)
            }}
          >
            <Button className="btn soft">{t('import')}</Button>
          </FileTrigger>
          <Button
            className="btn danger-ghost"
            onPress={() =>
              setQuestion({
                title: t('reset'),
                message: t('resetConfirm'),
                action: t('reset'),
                run: () => {
                  resetData()
                  setP(defaultProfile())
                },
              })
            }
          >
            {t('reset')}
          </Button>
        </div>
      </section>

      {user && (
        <section className="card form">
          <h2>{t('account')}</h2>
          <div className="row wrap">
            <p className="muted small" dir="auto">
              {t('signedInAs', { name: user })}
            </p>
            <Button className="btn soft small" onPress={() => void signOut()}>
              {t('signOut')}
            </Button>
          </div>
        </section>
      )}

      {user && <McpConnect />}

      <section className="card form">
        <Button className="btn soft" onPress={() => setFeedbackOpen(true)}>
          {t('feedback')}
        </Button>
      </section>

      {!installed && (
        <section className="card form">
          <Button
            className="btn soft"
            onPress={() =>
              void install().then((r) => {
                if (r === 'manual') toast(t('installManual'))
              })
            }
          >
            {t('installApp')}
          </Button>
        </section>
      )}

      <p className="muted small num">{t('versionFrom', { d: formatDateTime(__BUILT_AT__, settings.lang) })}</p>

      <Sheet open={feedbackOpen} onClose={() => setFeedbackOpen(false)} title={t('feedback')}>
        <div className="form">
          <TextField label={t('feedbackLabel')} value={feedback} onChange={setFeedback} rows={5} autoFocus />
          <Button className="btn" isDisabled={!feedback.trim() || sending} onPress={() => void sendFeedback()}>
            {t('feedbackSend')}
          </Button>
        </div>
      </Sheet>

      <ConfirmDialog question={question} onClose={() => setQuestion(null)} />
    </div>
  )
}
