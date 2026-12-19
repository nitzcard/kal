import { useT } from '../lib/i18n'
import { foodDensity } from '../lib/density'
import type { Macros } from '../types'
import { InfoTip } from './InfoTip'

/**
 * A food's calories per gram and its protein in 100 g against 10 g (src/lib/density.ts), as small chips at the end
 * of its row: "1g:2.7cal 💪×2.6". Left out without the food's weight. `kcal={false}` where the row already gives calories per 100 g.
 */
export function DensityChips({
  m,
  grams,
  kcal = true,
}: {
  m: Pick<Macros, 'kcal' | 'protein'>
  grams?: number
  kcal?: boolean
}) {
  const { t, n } = useT()
  const d = foodDensity(m, grams)
  if (!d || (!kcal && d.protein === null)) return null
  return (
    <span className="density">
      {kcal && (
        <span className="density-chip kcal num">
          <bdi dir="ltr" aria-hidden="true">
            {t('kcalPerGram', { n: n(d.kcal, 1) })}
          </bdi>
          <span className="sr-only">{t('kcalPerGramLong', { n: n(d.kcal, 1) })}</span>
        </span>
      )}
      {d.protein !== null && (
        <span className="density-chip protein num">
          <span aria-hidden="true">💪</span>
          <span className="sr-only">{t('proteinPerGram')} </span>
          <bdi dir="ltr">×{n(d.protein, 1)}</bdi>
        </span>
      )}
    </span>
  )
}

/** What the chips mean, with the two chips as they look on a row. */
export function DensityLegend() {
  const { t } = useT()
  return (
    <>
      <p className="small">
        <span className="density">
          <span className="density-chip kcal num">
            <bdi dir="ltr">{t('kcalPerGram', { n: '2.7' })}</bdi>
          </span>
        </span>{' '}
        {t('densityInfoKcal')}
      </p>
      <p className="small">
        <span className="density">
          <span className="density-chip protein num">
            <span aria-hidden="true">💪</span>
            <bdi dir="ltr">×2.6</bdi>
          </span>
        </span>{' '}
        {t('densityInfoProtein')}
      </p>
      <p className="muted small">{t('densityInfoWeight')}</p>
    </>
  )
}

/** The (i) that explains the chips. */
export function DensityInfo() {
  const { t } = useT()
  return (
    <InfoTip label={t('densityAbout')}>
      <DensityLegend />
    </InfoTip>
  )
}
