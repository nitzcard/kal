import { useT } from '../lib/i18n'
import { GOOD_PROTEIN_PER_100KCAL, kcalPerGram, proteinPer100Kcal } from '../lib/density'
import type { Macros } from '../types'

/**
 * A food's calories per gram and its protein per 100 kcal (src/lib/density.ts), as small chips at the end of its row:
 * "1g:2.7cal 💪100cal:9.5g". The protein chip turns bold from 10 g per 100 kcal, a good protein food. The calories
 * need the food's weight; `kcal={false}` where the row already gives calories per 100 g.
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
  const perG = kcal ? kcalPerGram(m, grams) : null
  const protein = m.protein * 100 >= 6 * m.kcal ? proteinPer100Kcal(m) : null
  if (perG === null && protein === null) return null
  return (
    <span className="density">
      {perG !== null && (
        <span className="density-chip kcal num">
          <bdi dir="ltr" aria-hidden="true">
            {t('kcalPerGram', { n: n(perG, 1, 0) })}
          </bdi>
          <span className="sr-only">{t('kcalPerGramLong', { n: n(perG, 1, 0) })}</span>
        </span>
      )}
      {protein !== null && (
        <span className={`density-chip protein num${protein >= GOOD_PROTEIN_PER_100KCAL ? ' good' : ''}`}>
          <span aria-hidden="true">💪</span>
          <bdi dir="ltr" aria-hidden="true">
            {t('proteinPer100Kcal', { n: n(protein, 1, 0) })}
          </bdi>
          <span className="sr-only">{t('proteinPer100KcalLong', { n: n(protein, 1, 0) })}</span>
        </span>
      )}
    </span>
  )
}
