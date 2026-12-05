import { useEffect, useState } from 'react'
import { Link } from 'react-aria-components'
import { api } from '../lib/api'
import { formatWithYear } from '../lib/date'
import { useT, type DictKey } from '../lib/i18n'
import { parseRows, researchPaperSchema, researchTopics, type ResearchPaper, type ResearchTopic } from '../schema'
import { Button } from '../components/Button'
import { Chips } from '../components/Chips'
import { InfoTip } from '../components/InfoTip'
import { PageTitle } from '../components/PageTitle'

type Filter = ResearchTopic | 'all'

const TOPIC_LABEL: Record<ResearchTopic, DictKey> = {
  nutrition: 'topicNutrition',
  training: 'topicTraining',
  physio: 'topicPhysio',
}
const DESIGN_LABEL: Record<ResearchPaper['design'], DictKey> = {
  meta: 'designMeta',
  review: 'designReview',
  rct: 'designRct',
}

async function fetchResearch(): Promise<ResearchPaper[]> {
  const body: unknown = await (await api('GET', '/api/research')).json()
  const list = body && typeof body === 'object' && 'papers' in body ? body.papers : []
  return parseRows(researchPaperSchema, list).rows
}

/** Studies from the daily research job (scripts/research.ts), newest first, filtered by topic. */
export default function Research() {
  const { t, lang } = useT()
  const [papers, setPapers] = useState<ResearchPaper[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [filter, setFilter] = useState<Filter>('all')

  useEffect(() => {
    let current = true
    fetchResearch()
      .then((list) => current && setPapers(list))
      .catch(() => current && setFailed(true))
    return () => {
      current = false
    }
  }, [])

  const shown = papers?.filter((p) => filter === 'all' || p.topics.includes(filter)) ?? []

  return (
    <div className="page">
      <div className="row">
        <PageTitle>{t('navResearch')}</PageTitle>
        <InfoTip label={t('researchAbout')}>
          <p className="small">{t('researchInfoSource')}</p>
          <p className="small">{t('researchInfoQuality')}</p>
          <p className="muted small">{t('researchInfoAi')}</p>
        </InfoTip>
      </div>

      <Chips<Filter>
        label={t('researchTopic')}
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'all', label: t('researchAll') },
          ...researchTopics.map((k) => ({ value: k, label: t(TOPIC_LABEL[k]) })),
        ]}
      />

      {failed ? (
        <section className="card form" role="alert">
          <p>{t('researchError')}</p>
          <Button
            className="btn soft"
            onPress={() => {
              setFailed(false)
              fetchResearch()
                .then(setPapers)
                .catch(() => setFailed(true))
            }}
          >
            {t('retry')}
          </Button>
        </section>
      ) : papers === null ? (
        <p className="muted" role="status" aria-busy="true">
          …
        </p>
      ) : shown.length === 0 ? (
        <p className="card muted">{t('researchEmpty')}</p>
      ) : (
        <ul className="research-list">
          {shown.map((p) => (
            <li key={p.pmid} className="card research">
              <p className="muted small">
                <strong className="research-design">{t(DESIGN_LABEL[p.design])}</strong> ·{' '}
                {p.topics.map((k) => t(TOPIC_LABEL[k])).join(', ')} · {formatWithYear(p.date, lang)}
              </p>
              <h2 className="card-title" dir="ltr" lang="en">
                {p.title}
              </h2>
              {p.summary ? (
                <p>{p.summary[lang]}</p>
              ) : (
                <p>
                  <span className="muted small">{t('researchFromAbstract')} </span>
                  <span dir="ltr" lang="en">
                    {p.conclusion}
                  </span>
                </p>
              )}
              <p className="muted small">
                {[
                  p.studies === undefined ? null : t('researchStudies', { n: p.studies }),
                  p.n === undefined ? null : t('researchPeople', { n: p.n.toLocaleString(lang) }),
                  p.journal || null,
                ]
                  .filter((x) => x !== null)
                  .join(' · ')}
              </p>
              <Link
                className="small"
                href={`https://pubmed.ncbi.nlm.nih.gov/${p.pmid}/`}
                target="_blank"
                rel="noreferrer"
              >
                {t('researchOpen')} ↗
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
