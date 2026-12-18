import { Link } from 'react-aria-components'
import { useT, type DictKey } from '../../lib/i18n'
import { PageTitle } from '../../components/PageTitle'
import css from './Guide.module.css'

/** Each check: its title and one or two plain sentences. */
const CHECKS: [DictKey, DictKey][] = [
  ['guideTypeT', 'guideTypeB'],
  ['guideSizeT', 'guideSizeB'],
  ['guideWhoT', 'guideWhoB'],
  ['guideControlT', 'guideControlB'],
  ['guideEffectT', 'guideEffectB'],
  ['guideRiskT', 'guideRiskB'],
  ['guidePaidT', 'guidePaidB'],
  ['guideOneT', 'guideOneB'],
]

/** `/research/guide`: a short how-to on judging a study, linked from the Research page. */
export function ResearchGuide() {
  const { t } = useT()
  return (
    <div className="page">
      <PageTitle>{t('researchGuide')}</PageTitle>
      <Link className="small" href="/research">
        {t('researchShowAll')}
      </Link>
      <p className="muted">{t('guideIntro')}</p>
      <ol className={`card ${css.list}`}>
        {CHECKS.map(([title, body]) => (
          <li key={title}>
            <strong>{t(title)}</strong>
            <p>{t(body)}</p>
          </li>
        ))}
      </ol>
      <p className="small">{t('guideInKal')}</p>
    </div>
  )
}
