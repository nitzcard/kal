import { useMemo, useState } from 'react'
import { useStore } from '../../store'
import { profileSchema, weightEntrySchema } from '../../schema'
import { useT, type DictKey } from '../../lib/i18n'
import { todayKey } from '../../lib/date'
import { ageFromBirthYear, computeTargets, latestWeight } from '../../lib/tdee'
import { DEFAULT_PROTEIN_PER_KG, defaultFiber, type Activity, type Goal, type Profile } from '../../types'
import { NumberField } from '../../components/Field'
import { Button } from '../../components/Button'
import { Select } from '../../components/Select'
import { Segmented } from '../../components/Segmented'

const MIN_AGE = 10

const ACTIVITIES: Activity[] = ['sedentary', 'light', 'moderate', 'active', 'very']
const GOALS: Goal[] = ['lose', 'maintain', 'gain']

const defaultProfile = (): Profile => ({
  sex: 'male',
  birthYear: new Date().getFullYear() - 30,
  heightCm: 175,
  activity: 'light',
  goal: 'lose',
  rate: 0.5,
  tdeeMode: 'formula',
})

/**
 * The profile and the targets it gives, previewed live. It edits a copy and saves on Save; it starts from the stored
 * profile, so the page remounts it (by key) when an import or reset replaces that.
 */
export function ProfileForm() {
  const { t, n } = useT()
  const storedProfile = useStore((s) => s.profile)
  const setProfile = useStore((s) => s.setProfile)
  const weights = useStore((s) => s.weights)
  const entries = useStore((s) => s.entries)
  const setWeight = useStore((s) => s.setWeight)

  const [p, setP] = useState<Profile>(storedProfile ?? defaultProfile())
  const [firstWeight, setFirstWeight] = useState<number | ''>('')
  const [savedAt, setSavedAt] = useState(0)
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

  return (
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
        <NumberField label={t('birthYear')} value={p.birthYear} onChange={(v) => upd('birthYear', Number(v))} integer />
        <NumberField label={t('height')} value={p.heightCm} onChange={(v) => upd('heightCm', Number(v))} integer />
      </div>
      {!current && (
        <NumberField
          label={t('firstWeight')}
          value={firstWeight}
          onChange={setFirstWeight}
          step="0.01"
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
        placeholder={String(defaultFiber(preview.kcal))}
      />
      <span className="muted small hint">{t('fiberMinHint', { d: defaultFiber(preview.kcal) })}</span>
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
  )
}
