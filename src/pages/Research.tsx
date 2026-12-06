import { useEffect, useState } from 'react'
import { z } from 'zod/mini'
import { Link } from 'react-aria-components'
import { api } from '../lib/api'
import { formatDateTime, formatWithYear } from '../lib/date'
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
const QUALITY_LABEL: Record<NonNullable<ResearchPaper['card']>['quality'], DictKey> = {
  low: 'qualityLow',
  medium: 'qualityMedium',
  high: 'qualityHigh',
}
const DESIGN_LABEL: Record<ResearchPaper['design'], DictKey> = {
  meta: 'designMeta',
  review: 'designReview',
  rct: 'designRct',
}

interface ResearchData {
  papers: ResearchPaper[]
  /** ISO time the job last finished, or null if it never has. */
  fetchedAt: string | null
}

const researchBody = z.object({ papers: z.array(z.unknown()), fetchedAt: z.nullish(z.string()) })

async function fetchResearch(): Promise<ResearchData> {
  const body = researchBody.safeParse(await (await api('GET', '/api/research')).json())
  if (!body.success) return { papers: [], fetchedAt: null }
  return { papers: parseRows(researchPaperSchema, body.data.papers).rows, fetchedAt: body.data.fetchedAt ?? null }
}

type RefreshState = 'idle' | 'sending' | 'started' | 'busy' | 'off' | 'failed'

/** The (i) content: where studies come from, and a button that starts the job right now. */
function ResearchInfo() {
  const { t } = useT()
  const [state, setState] = useState<RefreshState>('idle')
  const refresh = async () => {
    setState('sending')
    try {
      await api('POST', '/api/research/refresh')
      setState('started')
    } catch (e) {
      const status = e instanceof Error ? e.message.slice(-3) : ''
      setState(status === '429' ? 'busy' : status === '501' ? 'off' : 'failed')
    }
  }
  const message: Partial<Record<RefreshState, DictKey>> = {
    started: 'researchRefreshStarted',
    busy: 'researchRefreshBusy',
    off: 'researchRefreshOff',
    failed: 'researchRefreshFailed',
  }
  const key = message[state]
  return (
    <>
      <p className="small">{t('researchInfoSource')}</p>
      <p className="small">
        <strong>{t('researchSources')}</strong>
      </p>
      <ul className="small">
        <li>{t('researchSourcePubmed')}</li>
        <li>{t('researchSourceAi')}</li>
      </ul>
      <p className="small">{t('researchInfoQuality')}</p>
      <p className="muted small">{t('researchInfoAi')}</p>
      <Button className="btn" isDisabled={state === 'sending'} onPress={() => void refresh()}>
        {t(state === 'sending' ? 'researchRefreshing' : 'researchRefresh')}
      </Button>
      {key && (
        <p className="small" role="status">
          {t(key)}
        </p>
      )}
    </>
  )
}

/** Studies from the daily research job (scripts/research.ts), newest first, filtered by topic. */
export default function Research() {
  const { t, lang } = useT()
  const [data, setData] = useState<ResearchData | null>(null)
  const [failed, setFailed] = useState(false)
  const [filter, setFilter] = useState<Filter>('all')

  useEffect(() => {
    let current = true
    fetchResearch()
      .then((d) => current && setData(d))
      .catch(() => current && setFailed(true))
    return () => {
      current = false
    }
  }, [])

  const shown = data?.papers.filter((p) => filter === 'all' || p.topics.includes(filter)) ?? []

  return (
    <div className="page">
      <div className="row">
        <PageTitle>{t('navResearch')}</PageTitle>
        <InfoTip label={t('researchAbout')}>
          <ResearchInfo />
        </InfoTip>
      </div>
      {data && (
        <p className="muted small">
          {data.fetchedAt ? t('researchLast', { when: formatDateTime(data.fetchedAt, lang) }) : t('researchNever')}
        </p>
      )}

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
                .then(setData)
                .catch(() => setFailed(true))
            }}
          >
            {t('retry')}
          </Button>
        </section>
      ) : data === null ? (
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
              {p.card ? (
                <>
                  <h2 className="card-title">{p.card[lang].title}</h2>
                  <p>{p.card[lang].summary}</p>
                  <p>
                    <strong>{t('researchConclusion')}:</strong> {p.card[lang].conclusion}
                  </p>
                  <p className="small">
                    <span className={`quality ${p.card.quality}`}>
                      {t('researchQuality')}: {t(QUALITY_LABEL[p.card.quality])}
                    </span>{' '}
                    <span className="muted">{p.card[lang].why}</span>
                  </p>
                </>
              ) : (
                <>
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
                </>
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
