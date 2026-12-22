/**
 * Gives a card (English and Hebrew) to stored studies that have none, with the free AI (`./ai`), on the Worker's
 * cron (cloudflare.config.ts `triggers`). The daily job (scripts/research.ts) stores a study bare when no AI answers it;
 * this mends a few at a time, so the page is translated within the hour without any key or token.
 */
import {
  COUNT_VERSION,
  evaluate,
  parseArticles,
  parseCard,
  cardProblem,
  SUMMARY_SYSTEM,
  summaryUser,
  toPaper,
  type Candidate,
} from '../scripts/researchLib.ts'
import { researchPaperSchema, type ResearchCard, type ResearchPaper } from '../src/schema'
import { askAi, BUSY, type AiBinding } from './ai'

/** Studies per cron run: each is one PubMed read and up to two AI answers, well inside a Worker's limits. */
export const MEND_PER_RUN = 4
/** Studies re-counted per cron run: one PubMed read for all of them and no AI. */
export const RECOUNT_PER_RUN = 20

/**
 * The bare studies: the least tried first, then the newest. A study the AI keeps failing on goes to the back, so it
 * can't hold up the rest.
 */
async function bareStudies(db: D1Database, limit: number) {
  const { results } = await db
    .prepare(
      "SELECT data FROM research WHERE json_extract(data, '$.card') IS NULL AND json_extract(data, '$.summary') IS NULL ORDER BY mend_tries, added DESC, pmid DESC LIMIT ?1",
    )
    .bind(limit)
    .all<{ data: string }>()
  return papersOf(results)
}

function papersOf(results: { data: string }[]) {
  return results.flatMap((r) => {
    try {
      const p = researchPaperSchema.safeParse(JSON.parse(r.data))
      return p.success ? [p.data] : []
    } catch {
      return []
    }
  })
}

/** A card from the free AI, or why there is none; a second try is told what was wrong with the first. */
async function summarize(ai: AiBinding, user: string): Promise<{ card: ResearchCard } | { problem: string }> {
  let fix = ''
  let problem = ''
  for (let attempt = 0; attempt < 2; attempt++) {
    const content = await askAi(ai, [
      { role: 'system', content: SUMMARY_SYSTEM },
      { role: 'user', content: user + fix },
    ])
    const card = parseCard(content)
    if (card) return { card }
    problem = cardProblem(content)
    fix = `\n\nYour previous answer could not be used (${problem}). Answer again with complete JSON: every field in both "en" and "he", none empty, no double quote inside any text.`
  }
  return { problem: `unusable answer: ${problem}` }
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 300)

/** What the last run did, for GET /api/research (`mend`): finding out why studies stay bare needs no log access. */
async function note(db: D1Database, text: string, at = new Date().toISOString()) {
  await db
    .prepare(
      'INSERT INTO research_run (id, mend_at, mend_note) VALUES (1, ?1, ?2) ON CONFLICT (id) DO UPDATE SET mend_at = excluded.mend_at, mend_note = excluded.mend_note',
    )
    .bind(at, text)
    .run()
}

/** Mends up to `limit` bare studies; returns how many got a card or were removed (rated low, or no longer good enough). */
export async function mendResearch(
  env: { DB: D1Database; AI?: AiBinding },
  limit = MEND_PER_RUN,
  fetchPubmed: (pmids: string[]) => Promise<string> = readPubmed,
): Promise<number> {
  const ai = env.AI
  if (!ai) return 0
  const db = env.DB
  const bare = await bareStudies(db, limit)
  if (bare.length === 0) return 0
  let articles
  try {
    articles = parseArticles(await fetchPubmed(bare.map((p) => p.pmid)))
  } catch (e) {
    await note(db, `PubMed: ${message(e)}`)
    return 0
  }
  let mended = 0
  const problems: string[] = []
  for (const p of bare) {
    const article = articles.find((a) => a.pmid === p.pmid)
    const c = article && evaluate(article, p.topics, p.added)
    if (article && !c) {
      // PubMed answered and the study no longer passes the quality bar (retracted, a protocol, too small): it can
      // never get a card, so it goes. A study PubMed didn't return (it may be down) is left for the next run.
      await db.prepare('DELETE FROM research WHERE pmid = ?1').bind(p.pmid).run()
      mended++
      continue
    }
    if (!c) {
      problems.push(`${p.pmid}: not returned by PubMed`)
      continue
    }
    let out: { card: ResearchCard } | { problem: string }
    try {
      out = await summarize(ai, summaryUser(c))
    } catch (e) {
      const why = message(e)
      // Today's free allowance is used up (or the AI is busy): not the study's fault, and the rest would fail too.
      if (BUSY.test(why)) {
        problems.push(`AI busy: ${why}`)
        break
      }
      out = { problem: `AI error: ${why}` }
    }
    const paper = 'card' in out ? toPaper(c, out.card) : null
    if (!paper) {
      problems.push(`${p.pmid}: ${'problem' in out ? out.problem : 'card failed the schema'}`)
      await db.prepare('UPDATE research SET mend_tries = mend_tries + 1 WHERE pmid = ?1').bind(p.pmid).run()
      continue
    }
    // Rated low by the AI: removed, as the daily job does.
    if (paper.card?.quality === 'low') await db.prepare('DELETE FROM research WHERE pmid = ?1').bind(p.pmid).run()
    else await db.prepare('UPDATE research SET data = ?1 WHERE pmid = ?2').bind(JSON.stringify(paper), p.pmid).run()
    mended++
  }
  await note(db, `${mended} of ${bare.length} mended${problems.length ? `; ${problems.join('; ')}` : ''}`)
  return mended
}

async function readPubmed(pmids: string[]): Promise<string> {
  const body = new URLSearchParams({ db: 'pubmed', retmode: 'xml', id: pmids.join(','), tool: 'kal-research' })
  const res = await fetch('https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi', {
    method: 'POST',
    body,
    headers: { 'User-Agent': 'kal-research (https://github.com/nitzcard/kal)' },
  })
  if (!res.ok) throw new Error(`PubMed ${res.status}`)
  return res.text()
}

/** Whether a text the AI wrote gives a number that was read wrong ("2 participants" for 2 million). */
function cites(texts: (string | undefined)[], wrong: (number | undefined)[]) {
  const nums = wrong.filter((v): v is number => v !== undefined)
  return texts.some(
    (t) =>
      t !== undefined &&
      nums.some((v) => new RegExp(`(^|[^\\d.,])(${v}|${v.toLocaleString('en-US')})(?![\\d]|[.,]\\d)`).test(t)),
  )
}

/**
 * The stored study with its counts read again. Its card stays (the quality cap applied again) unless it cites a
 * number that changed: then it goes, and `mendResearch` writes a new one from the right numbers.
 */
export function recounted(p: ResearchPaper, c: Candidate): ResearchPaper | null {
  const wrong = [c.n === p.n ? undefined : p.n, c.studies === p.studies ? undefined : p.studies]
  const card = p.card && !cites([...Object.values(p.card.en), ...Object.values(p.card.he)], wrong) ? p.card : null
  const summary = p.summary && !cites([p.summary.en, p.summary.he], wrong) ? p.summary : undefined
  const paper = toPaper(c, card)
  if (!paper) return null
  return !paper.card && summary ? { ...paper, summary } : paper
}

/**
 * Reads people and studies again for stored studies counted by an older reading (COUNT_VERSION), up to `limit` a
 * run (see `recounted`); one that no longer passes the quality bar goes, as in `mendResearch`. Returns how many were
 * read.
 */
export async function recountResearch(
  env: { DB: D1Database },
  limit = RECOUNT_PER_RUN,
  fetchPubmed: (pmids: string[]) => Promise<string> = readPubmed,
): Promise<number> {
  const { results } = await env.DB.prepare(
    "SELECT data FROM research WHERE coalesce(json_extract(data, '$.counted'), 0) < ?1 ORDER BY added DESC LIMIT ?2",
  )
    .bind(COUNT_VERSION, limit)
    .all<{ data: string }>()
  const stored = papersOf(results)
  if (stored.length === 0) return 0
  const articles = parseArticles(await fetchPubmed(stored.map((p) => p.pmid)))
  if (articles.length === 0) return 0
  for (const p of stored) {
    const article = articles.find((a) => a.pmid === p.pmid)
    const c = article && evaluate(article, p.topics, p.added)
    if (article && !c) {
      await env.DB.prepare('DELETE FROM research WHERE pmid = ?1').bind(p.pmid).run()
      continue
    }
    const paper = c ? recounted(p, c) : { ...p, counted: COUNT_VERSION }
    if (!paper) continue
    await env.DB.prepare('UPDATE research SET data = ?1 WHERE pmid = ?2').bind(JSON.stringify(paper), p.pmid).run()
  }
  return stored.length
}
