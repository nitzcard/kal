import { useT } from '../../lib/i18n'
import type { Macros } from '../../types'
import type { Targets } from '../../lib/tdee'
import { meetsProteinMin, proteinPerKg } from '../../lib/protein'
import { Icon, MacroBar, Ring } from '../../components/ui'
import { Button } from '../../components/Button'

/** The day's ring, what is left of the target, and the macro bars. */
export function DaySummary({
  totals,
  targets,
  onAsk,
}: {
  totals: Required<Macros>
  targets: Targets
  onAsk: () => void
}) {
  const { t, n } = useT()
  const remaining = targets.kcal - totals.kcal
  const perKg = proteinPerKg(totals.protein, targets.weightKg)
  return (
    <section className="card summary">
      <Ring value={totals.kcal} max={targets.kcal}>
        <strong className="big num">{n(totals.kcal)}</strong>
        <span className="muted">{t('eaten')}</span>
      </Ring>
      <div className="summary-side">
        <div className="kv">
          <span className="muted">{remaining >= 0 ? t('remaining') : t('over')}</span>
          <strong className="num">
            {n(Math.abs(remaining))} <small>{t('kcal')}</small>
          </strong>
        </div>
        <div className="kv">
          <span className="muted">{t('target')}</span>
          <strong className="num">
            {n(targets.kcal)} <small>{t('kcal')}</small>
          </strong>
        </div>
        {/* Maintenance with no custom target: TDEE equals the target, so it would only repeat it. */}
        {Math.round(targets.tdee) !== targets.kcal && (
          <div className="kv">
            <span className="muted">{t('tdee')}</span>
            <strong className="num">
              {n(targets.tdee)} <small>{t('kcal')}</small>
            </strong>
          </div>
        )}
      </div>
      <div className="macros">
        <MacroBar
          label={t('proteinMinShort')}
          value={totals.protein}
          target={targets.protein}
          color="var(--teal)"
          perKg={perKg === null ? undefined : { value: perKg, met: meetsProteinMin(perKg, targets.proteinPerKg) }}
        />
        <MacroBar label={t('fiberMinShort')} value={totals.fiber} target={targets.fiber} color="var(--leaf)" />
        <div className="macro-plain">
          <span>{t('carbs')}</span>
          <strong className="num">
            <bdi>{n(totals.carbs)}</bdi> {t('g')}
          </strong>
        </div>
        <div className="macro-plain">
          <span>{t('fat')}</span>
          <strong className="num">
            <bdi>{n(totals.fat)}</bdi> {t('g')}
          </strong>
        </div>
        <Button className="today-chip ask-chip" onPress={onAsk}>
          <Icon name="sparkles" filled size={14} />
          {t('askDay')}
        </Button>
      </div>
    </section>
  )
}
