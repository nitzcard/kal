import { useEffect, useEffectEvent, useState } from 'react'
import { z } from 'zod/mini'
import { Link } from 'react-aria-components'
import { api } from '../lib/api'
import { useStore } from '../store'
import { formatDateTime, formatWithYear } from '../lib/date'
import { useT, type DictKey } from '../lib/i18n'
import {
  parseRows,
  researchDesigns,
  researchPaperSchema,
  researchTopics,
  type ResearchPaper,
  type ResearchTopic,
} from '../schema'
import { Button } from '../components/Button'
import { Chips } from '../components/Chips'
import { SearchField } from '../components/Field'
import { InfoTip } from '../components/InfoTip'
import { Meter } from '../components/Meter'
import { PageTitle } from '../components/PageTitle'
import { Icon } from '../components/ui'

type Filter = ResearchTopic | 'all'
type DesignFilter = ResearchPaper['design'] | 'all'

const TOPIC_LABEL: Record<ResearchTopic, DictKey> = {
  nutrition: 'topicNutrition',
  training: 'topicTraining',
  physio: 'topicPhysio',
}
const POLL_MS = 8000
const STAGE_LABEL: Record<string, DictKey> = {
  queued: 'researchStageQueued',
  find: 'researchStageFind',
  write: 'researchStageWrite',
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
  /** Where the job is now, or null when none is running. */
  running: { stage: string; percent: number } | null
  /** The job's runs page on GitHub, where its log is, or null when not configured. */
  runsUrl: string | null
}

const researchBody = z.object({
  papers: z.array(z.unknown()),
  fetchedAt: z.nullish(z.string()),
  running: z.nullish(z.object({ stage: z.string(), percent: z.number() })),
  runsUrl: z.nullish(z.string()),
})

async function fetchResearch(): Promise<ResearchData> {
  const body = researchBody.safeParse(await (await api('GET', '/api/research')).json())
  if (!body.success) return { papers: [], fetchedAt: null, running: null, runsUrl: null }
  return {
    papers: parseRows(researchPaperSchema, body.data.papers).rows,
    fetchedAt: body.data.fetchedAt ?? null,
    running: body.data.running ?? null,
    runsUrl: body.data.runsUrl ?? null,
  }
}

type RefreshState = 'idle' | 'sending' | 'started' | 'busy' | 'off' | 'failed'

/** The (i) content: where studies come from, and a button that starts the job right now. */
function ResearchInfo({ running, onStarted }: { running: boolean; onStarted: () => void }) {
  const { t } = useT()
  const [state, setState] = useState<RefreshState>('idle')
  const signedOut = useStore((s) => s.status === 'signedOut')
  const refresh = async () => {
    setState('sending')
    try {
      await api('POST', '/api/research/refresh')
      setState('started')
      onStarted()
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
      {!signedOut && (
        <Button className="btn" isDisabled={state === 'sending' || running} onPress={() => void refresh()}>
          {t(state === 'sending' ? 'researchRefreshing' : 'researchRefresh')}
        </Button>
      )}
      {key && (
        <p className="small" role="status">
          {t(key)}
        </p>
      )}
    </>
  )
}

/** Share one study: the phone's share sheet, or else copy its text and PubMed link. */
function ShareButton({ title, text, url }: { title: string; text: string; url: string }) {
  const { t } = useT()
  const [copied, setCopied] = useState(false)
  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title, text, url })
      else {
        await navigator.clipboard.writeText(`${title}\n${text}\n${url}`)
        setCopied(true)
        setTimeout(() => setCopied(false), 2000)
      }
    } catch {
      // Share sheet closed by the person: nothing to do.
    }
  }
  return (
    <>
      <Button className="icon-btn small" aria-label={t('researchShare')} onPress={() => void share()}>
        <Icon name="share" size={16} />
      </Button>
      {copied && (
        <span className="muted small" role="status">
          {t('researchLinkCopied')}
        </span>
      )}
    </>
  )
}

/** Studies from the daily research job (scripts/research.ts), newest first, filtered by topic. */
export default function Research({ pmid = null }: { pmid?: string | null }) {
  const { t, lang } = useT()
  const [data, setData] = useState<ResearchData | null>(null)
  const [failed, setFailed] = useState(false)
  const [filter, setFilter] = useState<Filter>('all')
  const [design, setDesign] = useState<DesignFilter>('all')
  const [query, setQuery] = useState('')

  const reload = () => {
    fetchResearch()
      .then(setData)
      .catch(() => setFailed(true))
  }
  const poll = useEffectEvent(reload)
  useEffect(() => poll(), [])
  // While the job runs, look again every few seconds: the bar moves and the studies appear as they are stored.
  const running = !!data?.running
  useEffect(() => {
    const timer = running ? setInterval(poll, POLL_MS) : undefined
    return () => clearInterval(timer)
  }, [running])

  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const shown =
    data?.papers.filter((p) => {
      if (pmid) return p.pmid === pmid
      if (filter !== 'all' && !p.topics.includes(filter)) return false
      if (design !== 'all' && p.design !== design) return false
      if (!words.length) return true
      // Search what the card shows, in the app language, plus the English original and the journal.
      const hay = [
        p.title,
        p.journal,
        p.conclusion,
        p.summary?.[lang],
        p.card?.[lang].title,
        p.card?.[lang].summary,
        p.card?.[lang].conclusion,
        ...p.topics.map((k) => t(TOPIC_LABEL[k])),
        t(DESIGN_LABEL[p.design]),
      ]
        .join(' ')
        .toLowerCase()
      return words.every((w) => hay.includes(w))
    }) ?? []

  return (
    <div className="page">
      <div className="row">
        <PageTitle>{t('navResearch')}</PageTitle>
        <InfoTip label={t('researchAbout')}>
          <ResearchInfo running={!!data?.running} onStarted={reload} />
        </InfoTip>
      </div>
      {data && !data.running && (
        <p className="muted small">
          {data.fetchedAt ? t('researchLast', { when: formatDateTime(data.fetchedAt, lang) }) : t('researchNever')}
        </p>
      )}

      {pmid && (
        <Link className="small" href="#/research">
          {t('researchShowAll')}
        </Link>
      )}
      {!pmid && (
        <>
          <SearchField
            label={t('researchSearch')}
            placeholder={t('researchSearch')}
            value={query}
            onChange={setQuery}
            autoFocus={false}
          />
          <Chips<Filter>
            label={t('researchTopic')}
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: t('researchAll') },
              ...researchTopics.map((k) => ({ value: k, label: t(TOPIC_LABEL[k]) })),
            ]}
          />
          <Chips<DesignFilter>
            label={t('researchType')}
            value={design}
            onChange={setDesign}
            options={[
              { value: 'all', label: t('researchAll') },
              ...researchDesigns.map((k) => ({ value: k, label: t(DESIGN_LABEL[k]) })),
            ]}
          />
        </>
      )}

      {data?.running && (
        <Link className="card job-progress" href={data.runsUrl ?? undefined} target="_blank" rel="noreferrer">
          <Meter
            label={t('researchRunning')}
            value={data.running.percent}
            valueText={`${data.running.percent}%`}
            className="job-meter"
          >
            <span className="row small">
              <span>{t(STAGE_LABEL[data.running.stage] ?? 'researchStageWrite')}</span>
              <span className="muted num">{data.running.percent}%</span>
            </span>
          </Meter>
        </Link>
      )}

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
        <p className="card muted">
          {t(pmid ? 'researchGone' : data.papers.length ? 'researchNoMatch' : 'researchEmpty')}
        </p>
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
              <div className="row">
                <Link
                  className="small"
                  href={`https://pubmed.ncbi.nlm.nih.gov/${p.pmid}/`}
                  target="_blank"
                  rel="noreferrer"
                >
                  {t('researchOpen')} ↗
                </Link>
                <ShareButton
                  title={p.card?.[lang].title ?? p.title}
                  text={p.card?.[lang].conclusion ?? p.summary?.[lang] ?? p.conclusion ?? ''}
                  url={`${location.origin}/#/research/${p.pmid}`}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
