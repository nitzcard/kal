import { Link } from 'react-aria-components'
import { useT, type DictKey } from '../../lib/i18n'
import { PageTitle } from '../../components/PageTitle'
import { QuickActions } from '../../components/QuickActions'
import css from './Guide.module.css'

type Item = [title: DictKey, body: DictKey]

/** The evidence pyramid, strongest (narrow top) to weakest (wide base). */
const PYRAMID: Item[] = [
  ['gpMetaT', 'gpMetaB'],
  ['gpRctT', 'gpRctB'],
  ['gpCohortT', 'gpCohortB'],
  ['gpCaseCtlT', 'gpCaseCtlB'],
  ['gpCaseT', 'gpCaseB'],
  ['gpLabT', 'gpLabB'],
  ['gpOpinionT', 'gpOpinionB'],
]

/** The few parts of a paper worth reading, in the order they appear. */
const READ: Item[] = [
  ['grAbsT', 'grAbsB'],
  ['grMethodsT', 'grMethodsB'],
  ['grResultsT', 'grResultsB'],
  ['grLimitsT', 'grLimitsB'],
  ['grFundT', 'grFundB'],
]

/** Each check: its title and one or two plain sentences. */
const CHECKS: Item[] = [
  ['guideSizeT', 'guideSizeB'],
  ['guideWhoT', 'guideWhoB'],
  ['guideControlT', 'guideControlB'],
  ['guideEffectT', 'guideEffectB'],
  ['guideRiskT', 'guideRiskB'],
  ['guideClaimT', 'guideClaimB'],
  ['guideOutcomeT', 'guideOutcomeB'],
  ['guideDropT', 'guideDropB'],
  ['guidePaidT', 'guidePaidB'],
  ['guideOneT', 'guideOneB'],
]

function Items({ items }: { items: Item[] }) {
  const { t } = useT()
  return (
    <ol className={css.list}>
      {items.map(([title, body]) => (
        <li key={title}>
          <strong>{t(title)}</strong>
          <p>{t(body)}</p>
        </li>
      ))}
    </ol>
  )
}

/** `/research/guide`: a short how-to on judging a study, linked from the Research page. */
export function ResearchGuide() {
  const { t } = useT()
  return (
    <div className="page">
      <div className="row">
        <PageTitle>{t('researchGuide')}</PageTitle>
        <QuickActions />
      </div>
      <Link className="small" href="/research">
        {t('researchShowAll')}
      </Link>
      <p className="muted">{t('guideIntro')}</p>
      <section className="card">
        <h2>{t('guidePyramid')}</h2>
        <ol className={css.pyramid}>
          {PYRAMID.map(([title, body], i) => (
            <li key={title} style={{ '--level': i }}>
              <strong className={css.tier}>{t(title)}</strong>
              <p className="small muted">{t(body)}</p>
            </li>
          ))}
        </ol>
      </section>
      <section className="card">
        <h2>{t('guideRead')}</h2>
        <p className="small muted">{t('guideReadSkip')}</p>
        <Items items={READ} />
      </section>
      <section className="card">
        <h2>{t('guideMistakes')}</h2>
        <Items items={CHECKS} />
      </section>
      <p className="small">{t('guideInKal')}</p>
    </div>
  )
}
