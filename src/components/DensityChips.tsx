import { useT } from '../lib/i18n'
import { densityRatio } from '../lib/density'
import type { Macros } from '../types'

/**
 * A food's calories per 100 g and its protein and fiber per calorie against a fixed reference (src/lib/density.ts), as
 * small chips at the end of its row: "165/100g 💪×1.9 🌿×0.3". The calories need the weight, so they are left out
 * without one, or when the row already says "per 100 g"; a ratio is left out when it can't be told or is 0.
 */
export function DensityChips({ m, grams }: { m: Pick<Macros, 'kcal' | 'protein' | 'fiber'>; grams?: number }) {
  const { t, n } = useT()
  const per100 = grams && grams > 0 ? Math.round((m.kcal / grams) * 100) : null
  const ratios = (
    [
      ['protein', '💪', densityRatio(m, 'protein')],
      ['fiber', '🌿', densityRatio(m, 'fiber')],
    ] as const
  ).filter(([, , r]) => r !== null)
  if (per100 === null && ratios.length === 0) return null
  return (
    <span className="density">
      {per100 !== null && (
        <span className="density-chip kcal num">
          <bdi dir="ltr" aria-hidden="true">
            {n(per100)}
            {t('per100Short')}
          </bdi>
          <span className="sr-only">{n(per100)}</span>
          <span className="sr-only">
            {' '}
            {t('kcal')} {t('per100')}
          </span>
        </span>
      )}
      {ratios.map(([key, emoji, r]) => (
        <span key={key} className={`density-chip ${key} num${r! >= 1 ? ' met' : ''}`}>
          <span aria-hidden="true">{emoji}</span>
          <span className="sr-only">{t(key === 'protein' ? 'proteinDensity' : 'fiberDensity')} </span>
          <bdi dir="ltr">×{n(r!, 1, 0)}</bdi>
        </span>
      ))}
    </span>
  )
}
