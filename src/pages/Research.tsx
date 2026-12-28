import { useEffect, useEffectEvent, useState } from 'react'
import css from './Research.module.css'
import { Link } from 'react-aria-components'
import { toast } from '../lib/toast'
import { api, fetchResearch } from '../lib/api'
import type { ResearchResponse } from '../lib/apiContract'
import { useStore } from '../store'
import { addDays, formatDateTime, formatWithYear, todayKey } from '../lib/date'
import { useT, type DictKey } from '../lib/i18n'
import { researchDesigns, researchTopics, type ResearchPaper, type ResearchTopic } from '../schema'
import { Button } from '../components/Button'
import { Chips } from '../components/Chips'
import { SearchField } from '../components/Field'
import { Select } from '../components/Select'
import { InfoTip } from '../components/InfoTip'
import { Meter } from '../components/Meter'
import { PageTitle } from '../components/PageTitle'
import { QuickActions } from '../components/QuickActions'
import { Icon } from '../components/ui'
import { ResearchGuide } from './research/Guide'

type Filter = ResearchTopic | 'all'
type DesignFilter = ResearchPaper['design'] | 'all'
type Period = 'all' | 'week' | 'month' | 'year'

/** How far back each time chip reaches, by the study's publication date. */
const PERIOD_DAYS: Record<Exclude<Period, 'all'>, number> = { week: 7, month: 31, year: 365 }
const PERIOD_LABEL: Record<Period, DictKey> = {
  all: 'researchAnyTime',
  week: 'researchWeek',
  month: 'researchMonth',
  year: 'researchYear',
}
const periods: Period[] = ['all', 'week', 'month', 'year']

/**
 * When a study came out: PubMed's date, which for a journal issue can lie months ahead, capped at the day it was
 * fetched (it was out by then).
 */
const published = (p: ResearchPaper) => (p.date > p.added ? p.added : p.date)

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
        <Button className="btn primary" isDisabled={state === 'sending' || running} onPress={() => void refresh()}>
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

/** Copies the link to one study's card in Kal. */
function CopyLinkButton({ pmid }: { pmid: string }) {
  const { t } = useT()
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${location.origin}/research/${pmid}`)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast(t('copyFailed'))
    }
  }
  return (
    <Button className="btn soft block" onPress={() => void copy()}>
      <Icon name={copied ? 'check' : 'share'} size={18} />
      <span role="status">{t(copied ? 'researchLinkCopied' : 'researchShare')}</span>
    </Button>
  )
}

/** Studies from the daily research job (scripts/research.ts), newest publication first, filtered by topic and time. */
export default function Research({ pmid = null }: { pmid?: string | null }) {
  if (pmid === 'guide') return <ResearchGuide />
  return <Studies pmid={pmid} />
}

function Studies({ pmid }: { pmid: string | null }) {
  const { t, lang } = useT()
  const [data, setData] = useState<ResearchResponse | null>(null)
  const [failed, setFailed] = useState(false)
  const [filter, setFilter] = useState<Filter>('all')
  const [design, setDesign] = useState<DesignFilter>('all')
  const [period, setPeriod] = useState<Period>('all')
  const [query, setQuery] = useState('')

  const reload = () => {
    fetchResearch()
      .then((d) => {
        setData(d)
        setFailed(false)
      })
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
  const since = period === 'all' ? '' : addDays(todayKey(), 1 - PERIOD_DAYS[period])
  const shown = (
    data?.papers.filter((p) => {
      if (pmid) return p.pmid === pmid
      if (filter !== 'all' && !p.topics.includes(filter)) return false
      if (design !== 'all' && p.design !== design) return false
      if (published(p) < since) return false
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
  )
    // The server sends them in the order they were fetched; a fetch also finds older studies, so sort by publication.
    .toSorted((a, b) => published(b).localeCompare(published(a)))

  return (
    <div className="page">
      <div className="row">
        <PageTitle>{t('navResearch')}</PageTitle>
        <InfoTip label={t('researchAbout')}>
          <ResearchInfo running={!!data?.running} onStarted={reload} />
        </InfoTip>
        <QuickActions />
      </div>
      <p className={`small ${css.underTitle}`}>
        <span className="muted">
          {data &&
            !data.running &&
            (data.fetchedAt ? t('researchLast', { when: formatDateTime(data.fetchedAt, lang) }) : t('researchNever'))}
        </span>
        <Link href="/research/guide">{t('researchGuide')}</Link>
      </p>

      {pmid && (
        <Link className="small" href="/research">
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
            layout="grid"
            label={t('researchTopic')}
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: t('researchAll') },
              ...researchTopics.map((k) => ({ value: k, label: t(TOPIC_LABEL[k]) })),
            ]}
          />
          <div className={css.selects}>
            <Select<DesignFilter>
              label={t('researchType')}
              value={design}
              onChange={setDesign}
              options={[
                { value: 'all', label: t('researchAll') },
                ...researchDesigns.map((k) => ({ value: k, label: t(DESIGN_LABEL[k]) })),
              ]}
            />
            <Select<Period>
              label={t('researchWhen')}
              value={period}
              onChange={setPeriod}
              options={periods.map((k) => ({ value: k, label: t(PERIOD_LABEL[k]) }))}
            />
          </div>
        </>
      )}

      {data?.running && (
        <Link className={`card ${css.jobProgress}`} href={data.runsUrl ?? undefined} target="_blank" rel="noreferrer">
          <Meter
            label={t('researchRunning')}
            value={data.running.percent}
            valueText={`${data.running.percent}%`}
            className={css.jobMeter}
          >
            <span className="row small">
              <span>{t(STAGE_LABEL[data.running.stage] ?? 'researchStageWrite')}</span>
              <span className="muted num">{data.running.percent}%</span>
            </span>
          </Meter>
        </Link>
      )}

      {failed && !data ? (
        <section className="card form" role="alert">
          <p>{t('researchError')}</p>
          <Button
            className="btn primary"
            onPress={() => {
              setFailed(false)
              reload()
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
        <ul className={css.list}>
          {shown.map((p) => (
            <li key={p.pmid} className={`card selectable ${css.card}`}>
              <p className="muted small">
                <strong className={css.design}>{t(DESIGN_LABEL[p.design])}</strong> ·{' '}
                {p.topics.map((k) => t(TOPIC_LABEL[k])).join(', ')} · {formatWithYear(published(p), lang)}
                {!p.card && !p.summary && ` · ${t('researchPending')}`}
              </p>
              {p.card ? (
                <>
                  <h2 className="card-title">{p.card[lang].title}</h2>
                  <p>{p.card[lang].summary}</p>
                  <p>
                    <strong>{t('researchConclusion')}:</strong> {p.card[lang].conclusion}
                  </p>
                  <p className="small">
                    <span className={`${css.quality} ${css[p.card.quality] ?? ''}`}>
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
              <CopyLinkButton pmid={p.pmid} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
