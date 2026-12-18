/**
 * Gives a card (English and Hebrew) to stored studies that have none, with the free AI (`./ai`), on the Worker's
 * cron (wrangler.jsonc `triggers`). The daily job (scripts/research.ts) stores a study bare when no AI answers it;
 * this mends a few at a time, so the page is translated within the hour without any key or token.
 */
import {
  evaluate,
  parseArticles,
  parseCard,
  cardProblem,
  SUMMARY_SYSTEM,
  summaryUser,
  toPaper,
  UNCARDED_SQL,
} from '../scripts/researchLib.ts'
import { researchPaperSchema, type ResearchCard } from '../src/schema'
import { askAi, type AiBinding } from './ai'

/** Studies per cron run: each is one PubMed read and up to two AI answers, well inside a Worker's limits. */
export const MEND_PER_RUN = 4

/** The bare studies, newest first. */
async function bareStudies(db: D1Database, limit: number) {
  const { results } = await db.prepare(UNCARDED_SQL.replace(/;$/, ` LIMIT ${limit};`)).all<{ data: string }>()
  return results.flatMap((r) => {
    try {
      const p = researchPaperSchema.safeParse(JSON.parse(r.data))
      return p.success ? [p.data] : []
    } catch {
      return []
    }
  })
}

/** A card from the free AI; a second try is told what was wrong with the first. */
async function summarize(ai: AiBinding, user: string): Promise<ResearchCard | null> {
  let fix = ''
  for (let attempt = 0; attempt < 2; attempt++) {
    const content = await askAi(ai, [
      { role: 'system', content: SUMMARY_SYSTEM },
      { role: 'user', content: user + fix },
    ])
    const card = parseCard(content)
    if (card) return card
    fix = `\n\nYour previous answer could not be used (${cardProblem(content)}). Answer again with complete JSON: every field in both "en" and "he", none empty, no double quote inside any text.`
  }
  return null
}

/** Mends up to `limit` bare studies; returns how many got a card or were removed (rated low, or no longer good enough). */
export async function mendResearch(
  env: { DB: D1Database; AI?: AiBinding },
  limit = MEND_PER_RUN,
  fetchPubmed: (pmids: string[]) => Promise<string> = readPubmed,
): Promise<number> {
  const ai = env.AI
  if (!ai) return 0
  const bare = await bareStudies(env.DB, limit)
  if (bare.length === 0) return 0
  const articles = parseArticles(await fetchPubmed(bare.map((p) => p.pmid)))
  let mended = 0
  for (const p of bare) {
    const article = articles.find((a) => a.pmid === p.pmid)
    const c = article && evaluate(article, p.topics, p.added)
    if (article && !c) {
      // PubMed answered and the study no longer passes the quality bar (retracted, a protocol, too small): it can
      // never get a card, so it goes. A study PubMed didn't return (it may be down) is left for the next run.
      await env.DB.prepare('DELETE FROM research WHERE pmid = ?1').bind(p.pmid).run()
      mended++
      continue
    }
    if (!c) continue
    const card = await summarize(ai, summaryUser(c)).catch(() => null)
    const paper = card && toPaper(c, card)
    if (!paper) continue
    // Rated low by the AI: removed, as the daily job does.
    if (paper.card?.quality === 'low') await env.DB.prepare('DELETE FROM research WHERE pmid = ?1').bind(p.pmid).run()
    else await env.DB.prepare('UPDATE research SET data = ?1 WHERE pmid = ?2').bind(JSON.stringify(paper), p.pmid).run()
    mended++
  }
  return mended
}

async function readPubmed(pmids: string[]): Promise<string> {
  const body = new URLSearchParams({ db: 'pubmed', retmode: 'xml', id: pmids.join(','), tool: 'kal-research' })
  const res = await fetch('https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi', { method: 'POST', body })
  if (!res.ok) throw new Error(`PubMed ${res.status}`)
  return res.text()
}
