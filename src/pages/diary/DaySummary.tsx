import { useT } from '../../lib/i18n'
import type { Macros } from '../../types'
import type { Targets } from '../../lib/tdee'
import { meetsProteinMin, proteinPerKg } from '../../lib/protein'
import { Icon, MacroBar, Ring } from '../../components/ui'
import { Button } from '../../components/Button'

/** The day's ring (eaten next to TDEE and the deficit or surplus against it) and the macro bars. */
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
  const perKg = proteinPerKg(totals.protein, targets.weightKg)
  // Rounded before subtracting, so the three numbers on screen add up.
  const balance = Math.round(totals.kcal) - Math.round(targets.tdee)
  return (
    <section className="card summary">
      {/* No calorie target: eaten fills the ring towards TDEE, in one neutral colour, with no over/under wording. */}
      <Ring value={totals.kcal} max={targets.tdee}>
        <strong className="big num">{n(totals.kcal)}</strong>
        <span className="muted">{t('eaten')}</span>
      </Ring>
      <div className="summary-side">
        <div className="kv">
          <span className="muted">
            <span>{t('tdee')}</span>
            {targets.tdeeSource === 'default' && ` · ${t('defaultTdee')}`}
          </span>
          <strong className="num">
            {n(targets.tdee)} <small>{t('kcal')}</small>
          </strong>
        </div>
        {/* Nothing logged is not a deficit of a whole day. */}
        {totals.kcal > 0 && (
          <div className="kv">
            <span className="muted">{t(balance === 0 ? 'balance' : balance > 0 ? 'surplus' : 'deficit')}</span>
            <strong className="num">
              {n(Math.abs(balance))} <small>{t('kcal')}</small>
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
