/** Tools over the Research page's studies (the daily research job): search them and read one. */
import { z } from 'zod/mini'
import { researchDesigns, researchTopics, type ResearchPaper } from '../../schema'
import { tool, type ToolContext, type Tool } from './core'

const pubmed = (pmid: string) => `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`

async function studies(c: ToolContext) {
  if (!c.research) throw new Error('Studies are not available here')
  return c.research()
}

/** One line per study: enough to pick one, without the long texts. */
const studyLine = (p: ResearchPaper) => ({
  pmid: p.pmid,
  date: p.date,
  title: p.card?.en.title ?? p.title,
  journal: p.journal,
  design: p.design,
  topics: p.topics,
  people: p.n,
  studiesPooled: p.studies,
  quality: p.card?.quality,
  conclusion: p.card?.en.conclusion ?? p.summary?.en ?? p.conclusion,
  url: pubmed(p.pmid),
})

/** Text a search matches: the paper's title and conclusion and the AI card in both languages. */
const studyText = (p: ResearchPaper) =>
  [p.title, p.journal, p.conclusion, p.summary?.en, p.summary?.he, p.card?.en, p.card?.he]
    .flatMap((x) => (x === undefined ? [] : typeof x === 'string' ? [x] : Object.values(x)))
    .join('\n')
    .toLowerCase()

export const RESEARCH_TOOLS: readonly Tool[] = [
  tool({
    name: 'find_studies',
    title: 'Find studies',
    description:
      'Recent studies (meta-analyses, reviews and trials from PubMed on nutrition, training and physiotherapy) that Kal collects daily for its Research page, newest first: title, design, people studied, quality rating, conclusion and PubMed link. Filter by words in the title or summaries (English or Hebrew), topic and design. Use get_study for one study in full.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', minLength: 1, description: 'Words that must all appear, e.g. "protein muscle"' },
        topic: { type: 'string', enum: researchTopics },
        design: { type: 'string', enum: researchDesigns, description: 'meta = meta-analysis, rct = randomized trial' },
        limit: { type: 'integer', minimum: 1, maximum: 100, description: 'default 20' },
      },
      additionalProperties: false,
    },
    args: z.object({
      query: z.optional(z.string().check(z.trim(), z.minLength(1), z.maxLength(200))),
      topic: z.optional(z.enum(researchTopics)),
      design: z.optional(z.enum(researchDesigns)),
      limit: z.optional(z.int().check(z.minimum(1), z.maximum(100))),
    }),
    run: async (c, a) => {
      const words = a.query?.toLowerCase().split(/\s+/) ?? []
      const all = await studies(c)
      const found = all.filter(
        (p) =>
          (!a.topic || p.topics.includes(a.topic)) &&
          (!a.design || p.design === a.design) &&
          words.every((w) => studyText(p).includes(w)),
      )
      return { total: found.length, of: all.length, studies: found.slice(0, a.limit ?? 20).map(studyLine) }
    },
  }),
  tool({
    name: 'get_study',
    title: 'One study',
    description:
      'One study from the Research page by its PubMed id, in full: the abstract’s own conclusion and the plain-language card (English and Hebrew) with its quality rating and reason.',
    inputSchema: {
      type: 'object',
      properties: { pmid: { type: 'string', pattern: '^\\d{1,10}$', description: 'PubMed id' } },
      required: ['pmid'],
      additionalProperties: false,
    },
    args: z.object({ pmid: z.string().check(z.regex(/^\d{1,10}$/)) }),
    run: async (c, a) => {
      const p = (await studies(c)).find((x) => x.pmid === a.pmid)
      if (!p) throw new Error(`No study ${a.pmid} in the Research list`)
      return { ...p, url: pubmed(p.pmid) }
    },
  }),
]
