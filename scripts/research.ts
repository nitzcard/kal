/**
 * The daily research job: finds new nutrition, training and physiotherapy studies on PubMed, keeps only strong ones
 * (scripts/researchLib.ts), summarizes them with the free Pollinations AI, and stores them in D1 for the Research
 * page. Runs every day from .github/workflows/research.yml; no paid AI and no API keys.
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
const POLLINATIONS = 'https://text.pollinations.ai/openai'
/** The free tier allows about one request at a time per IP; wait between studies and back off when it is busy. */
const AI_GAP_MS = 16_000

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

async function summarize(c: Candidate): Promise<ResearchCard | null> {
  /** After an unusable answer, the next try is told what was wrong. */
  let fix = ''
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(POLLINATIONS, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'openai',
          messages: [
            { role: 'system', content: SUMMARY_SYSTEM },
            { role: 'user', content: summaryUser(c) + fix },
          ],
          response_format: { type: 'json_object' },
        }),
        signal: AbortSignal.timeout(90_000),
      })
      if (res.ok) {
        const data = aiSchema.safeParse(await res.json())
        const content = data.success ? (data.data.choices[0]?.message.content ?? '') : ''
        const summary = parseCard(content)
        if (summary) return summary
        const problem = cardProblem(content)
        log(`  AI answer not usable (attempt ${attempt + 1}): ${problem}`)
        fix = `\n\nYour previous answer could not be used (${problem}). Answer again with complete JSON: every field in both "en" and "he", none empty, no double quote inside any text.`
      } else if (res.status !== 429 && res.status !== 402 && res.status < 500) {
        return null
      }
    } catch {
      // Timeout or network: try again.
    }
    await sleep(AI_GAP_MS * (attempt + 1))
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
async function mend() {
  if (dryRun) return
  const out = d1(['--json', '--command', UNCARDED_SQL])
  const rows = storedRows.parse(JSON.parse(out.slice(out.indexOf('[')))).flatMap((r) => r.results)
  const bare = rows.flatMap((r) => {
    const p = researchPaperSchema.safeParse(JSON.parse(r.data))
    return p.success ? [p.data] : []
  })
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

async function main() {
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
  runSql(finishedSql(now()))
  log(`Stored ${papers.length} studies (${papers.filter((p) => p.card).length} with an AI card)`)
}

await main()
