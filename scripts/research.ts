/**
 * The daily research job: finds new nutrition, training and physiotherapy studies on PubMed, keeps only strong ones
 * (scripts/researchLib.ts), summarizes them with a free AI (Cloudflare Workers AI, or Pollinations with a key), and stores them in D1 for the Research
 * page. Runs every day from .github/workflows/research.yml; no paid AI.
 *
 *   npm run research                 # last 3 days, into the deployed database
 *   npm run research -- --local      # into the local development database
 *   npm run research -- --dry-run    # print what it would store; touch no database
 *   npm run research -- --days 14    # look further back (e.g. to fill the page the first time)
 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { z } from 'zod/mini'
import {
  researchPaperSchema,
  researchTopics,
  type ResearchCard,
  type ResearchPaper,
  type ResearchTopic,
} from '../src/schema.ts'
import {
  aiProviders,
  aiRefusal,
  type AiProvider,
  evaluate,
  goodEnough,
  finishedSql,
  cardProblem,
  cardSql,
  insertSql,
  parseArticles,
  parseCard,
  progressSql,
  pickBest,
  pmidList,
  SUMMARY_SYSTEM,
  summaryUser,
  toPaper,
  topicQuery,
  type Candidate,
  UNCARDED_SQL,
  HIGH_SQL,
} from './researchLib.ts'

const args = process.argv.slice(2)
const dryRun = args.includes('--dry-run')
const target = args.includes('--local') ? '--local' : '--remote'
const daysArg = args.indexOf('--days')
const days = daysArg === -1 ? 3 : Number(args[daysArg + 1])
if (!Number.isInteger(days) || days < 1 || days > 60) throw new Error('--days must be 1–60')

const log = (line: string) => process.stdout.write(`${line}\n`)

const EUTILS = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils'
/** NCBI asks for at most 3 requests a second without an API key. */
const NCBI_GAP_MS = 400
const PROVIDERS = aiProviders(process.env)
/** Free tiers allow about one request at a time; wait between studies and back off when a service is busy. */
const AI_GAP_MS = 16_000
/** A service that refused the key (401/403) or is gone is not asked again this run. */
const deadProviders = new Set<string>()

async function get(url: string, init?: RequestInit): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(90_000) }).catch((e: unknown) => {
      if (attempt >= 2) throw e
      return null
    })
    if (res?.ok) return res
    if (res && res.status < 500 && res.status !== 429) throw new Error(`${url}: ${res.status}`)
    if (attempt >= 2) throw new Error(`${url}: ${res?.status ?? 'no answer'}`)
    await sleep(5000 * (attempt + 1))
  }
}

const esearchSchema = z.object({ esearchresult: z.object({ idlist: z.array(z.string()) }) })

async function search(topic: ResearchTopic): Promise<string[]> {
  const params = new URLSearchParams({
    db: 'pubmed',
    retmode: 'json',
    retmax: '500',
    datetype: 'mhda',
    reldate: String(days),
    term: topicQuery(topic),
    tool: 'kal-research',
  })
  const res = await get(`${EUTILS}/esearch.fcgi?${params.toString()}`)
  return esearchSchema.parse(await res.json()).esearchresult.idlist
}

async function fetchArticles(pmids: string[]) {
  const out = []
  for (let i = 0; i < pmids.length; i += 200) {
    const body = new URLSearchParams({
      db: 'pubmed',
      retmode: 'xml',
      id: pmids.slice(i, i + 200).join(','),
      tool: 'kal-research',
    })
    const res = await get(`${EUTILS}/efetch.fcgi`, { method: 'POST', body })
    out.push(...parseArticles(await res.text()))
    await sleep(NCBI_GAP_MS)
  }
  return out
}

function d1(sqlArgs: string[]): string {
  return execFileSync('npx', ['wrangler', 'd1', 'execute', 'kal', target, '--yes', ...sqlArgs], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  })
}

const d1Result = z.array(z.object({ results: z.array(z.object({ pmid: z.string() })) }))

/** The PMIDs among these that are already stored, so they are not summarized again. */
function alreadyStored(pmids: string[]): Set<string> {
  if (dryRun || pmids.length === 0) return new Set()
  const out = d1(['--json', '--command', `SELECT pmid FROM research WHERE pmid IN (${pmidList(pmids)})`])
  const rows = d1Result.parse(JSON.parse(out.slice(out.indexOf('[')))).flatMap((r) => r.results)
  return new Set(rows.map((r) => r.pmid))
}

const aiSchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.nullable(z.optional(z.string())) }) })),
})

/** One answer from one service: the text, or why there is none (logged). Busy: worth trying again later. */
async function ask(p: AiProvider, user: string): Promise<{ content: string } | { problem: string; busy: boolean }> {
  try {
    const res = await fetch(p.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(p.key ? { Authorization: `Bearer ${p.key}` } : {}) },
      body: JSON.stringify({
        model: p.model,
        messages: [
          { role: 'system', content: SUMMARY_SYSTEM },
          { role: 'user', content: user },
        ],
        max_tokens: 1500,
        ...(p.jsonMode ? { response_format: { type: 'json_object' } } : {}),
      }),
      signal: AbortSignal.timeout(90_000),
    })
    if (!res.ok) {
      const busy = res.status === 429 || res.status >= 500
      if (!busy && res.status !== 402) deadProviders.add(p.name)
      return { problem: aiRefusal(p, res.status, await res.text().catch(() => '')), busy }
    }
    const data = aiSchema.safeParse(await res.json())
    return { content: data.success ? (data.data.choices[0]?.message.content ?? '') : '' }
  } catch (e) {
    return { problem: `${p.name}: ${e instanceof Error ? e.message : String(e)}`, busy: true }
  }
}

async function summarize(c: Candidate): Promise<ResearchCard | null> {
  for (const p of PROVIDERS) {
    /** After an unusable answer, the next try is told what was wrong. */
    let fix = ''
    for (let attempt = 0; attempt < 3 && !deadProviders.has(p.name); attempt++) {
      if (attempt > 0) await sleep(AI_GAP_MS * attempt)
      const answer = await ask(p, summaryUser(c) + fix)
      if ('problem' in answer) {
        log(`  ${answer.problem} (attempt ${attempt + 1})`)
        if (!answer.busy) break
        continue
      }
      const summary = parseCard(answer.content)
      if (summary) return summary
      const problem = cardProblem(answer.content)
      log(`  ${p.name} answer not usable (attempt ${attempt + 1}): ${problem}`)
      fix = `\n\nYour previous answer could not be used (${problem}). Answer again with complete JSON: every field in both "en" and "he", none empty, no double quote inside any text.`
    }
  }
  return null
}

const now = () => new Date().toISOString()

/** Run SQL against D1 (not on a dry run). */
function runSql(sql: string) {
  if (dryRun) return
  const file = join(mkdtempSync(join(tmpdir(), 'kal-research-')), 'step.sql')
  writeFileSync(file, sql)
  d1(['--file', file])
}

const storedRows = z.array(z.object({ results: z.array(z.object({ data: z.string() })) }))

/**
 * Gives a card (English and Hebrew) to studies stored without one: on a busy day the free AI answers none, and the
 * study was kept bare, so the page showed only the English abstract line. The abstract is read from PubMed again.
 */
function storedPapers(sql: string): ResearchPaper[] {
  const out = d1(['--json', '--command', sql])
  const rows = storedRows.parse(JSON.parse(out.slice(out.indexOf('[')))).flatMap((r) => r.results)
  return rows.flatMap((r) => {
    const p = researchPaperSchema.safeParse(JSON.parse(r.data))
    return p.success ? [p.data] : []
  })
}

async function mend() {
  if (dryRun) return
  const bare = storedPapers(UNCARDED_SQL)
  if (bare.length === 0) return
  log(`Mending ${bare.length} stored studies without a card`)
  const articles = await fetchArticles(bare.map((p) => p.pmid))
  for (const [i, p] of bare.entries()) {
    const article = articles.find((a) => a.pmid === p.pmid)
    const c = article && evaluate(article, p.topics, p.added)
    if (!c) continue
    if (i > 0) await sleep(AI_GAP_MS)
    const card = await summarize(c)
    const paper = card && toPaper(c, card)
    log(`${paper ? (goodEnough(card) ? '✓' : '✗ low') : '·'} mend ${p.pmid} ${p.title.slice(0, 80)}`)
    if (paper) runSql(cardSql(paper))
  }
}

/**
 * Applies the code's quality bar (capCard) to stored studies rated high, so a stricter bar reaches the studies stored
 * before it. Reads the abstracts from PubMed again; no AI, so it costs none of the free AI allowance.
 */
async function recheck() {
  if (dryRun) return
  const high = storedPapers(HIGH_SQL)
  if (high.length === 0) return
  const articles = await fetchArticles(high.map((p) => p.pmid))
  let lowered = 0
  for (const p of high) {
    const article = articles.find((a) => a.pmid === p.pmid)
    const c = article && evaluate(article, p.topics, p.added)
    const paper = c && p.card ? toPaper(c, p.card) : null
    if (!paper || (paper.card?.quality === 'high' && paper.studies === p.studies)) continue
    runSql(cardSql(paper))
    if (paper.card?.quality !== 'high') lowered++
  }
  log(`Recheck: ${lowered} of ${high.length} high-rated studies are now medium`)
}

async function main() {
  if (PROVIDERS.length === 0)
    log('No AI service set up (CLOUDFLARE_* or POLLINATIONS_KEY): studies are stored without a card')
  else log(`AI: ${PROVIDERS.map((p) => `${p.name} (${p.model})`).join(', ')}`)
  runSql(progressSql('find', 2, now()))
  const added = new Date().toISOString().slice(0, 10)
  const topicsOf = new Map<string, ResearchTopic[]>()
  for (const topic of researchTopics) {
    for (const pmid of await search(topic)) topicsOf.set(pmid, [...(topicsOf.get(pmid) ?? []), topic])
    await sleep(NCBI_GAP_MS)
  }
  const stored = alreadyStored([...topicsOf.keys()])
  const fresh = [...topicsOf.keys()].filter((p) => !stored.has(p))
  log(`PubMed: ${topicsOf.size} matches in ${days} days, ${fresh.length} new`)

  const candidates = (await fetchArticles(fresh))
    .map((a) => evaluate(a, topicsOf.get(a.pmid) ?? [], added))
    .filter((c) => c !== null)
  const best = pickBest(candidates)
  log(`Quality: ${candidates.length} pass, keeping the best ${best.length}`)
  runSql(progressSql('write', 10, now()))

  const papers: ResearchPaper[] = []
  // Each study is stored as soon as it is written, with the progress, so a stopped job keeps what it did.
  for (const [i, c] of best.entries()) {
    if (i > 0) await sleep(AI_GAP_MS)
    const card = await summarize(c)
    // Rated low by the AI: not stored (README → Daily research job).
    const paper = goodEnough(card) ? toPaper(c, card) : null
    if (paper) papers.push(paper)
    log(`${card ? (paper ? '✓' : '✗ low') : '·'} ${c.design} ${c.pmid} ${c.title.slice(0, 80)}`)
    runSql(insertSql(paper ? [paper] : []) + progressSql('write', 10 + (85 * (i + 1)) / best.length, now()))
  }

  if (dryRun) {
    log(JSON.stringify(papers, null, 2))
    return
  }
  await mend()
  await recheck()
  runSql(finishedSql(now()))
  log(`Stored ${papers.length} studies (${papers.filter((p) => p.card).length} with an AI card)`)
}

await main()
