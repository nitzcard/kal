/**
 * The pure parts of the daily research job (scripts/research.ts): what to ask PubMed, how to read its XML, which
 * studies are good enough to keep, the free-AI summary prompt, and the SQL that stores them. No network here, so
 * it is all unit-tested (researchLib.test.ts).
 */
import {
  CARD_LIMITS,
  researchCardSchema,
  researchPaperSchema,
  type ResearchCard,
  type ResearchPaper,
  type ResearchTopic,
} from '../src/schema.ts'

/**
 * Each topic as a PubMed query over MeSH headings. The job searches by the day MeSH headings were added
 * (`datetype=mhda`), so every study it sees is already indexed: topic, publication type and "Humans" are known.
 */
export const TOPIC_QUERIES: Record<ResearchTopic, string> = {
  nutrition:
    '("Diet"[mh] OR "Diet Therapy"[mh] OR "Dietary Supplements"[mh] OR "Dietary Proteins"[mh] OR "Energy Intake"[mh] OR "Fasting"[mh] OR "Weight Loss"[mh] OR "Sports Nutritional Physiological Phenomena"[mh])',
  training:
    '("Resistance Training"[mh] OR "Exercise"[mh] OR "Muscle Strength"[mh] OR "High-Intensity Interval Training"[mh] OR "Physical Endurance"[mh] OR "Athletic Performance"[mh])',
  physio:
    '("Physical Therapy Modalities"[mh] OR "Exercise Therapy"[mh] OR "Physical Therapy Specialty"[mh] OR "Musculoskeletal Manipulations"[mh] OR "Athletic Injuries"[mh] OR "Rehabilitation"[mh] OR "Sports Medicine"[mh] OR "Recovery of Function"[mh] OR "Return to Sport"[mh] OR "Muscle Soreness"[mh] OR "Tendinopathy"[mh] OR "Cryotherapy"[mh] OR "Musculoskeletal Pain/therapy"[mh])',
}

/** The quality bar every query shares: strong designs only, in people, with an abstract, nothing retracted. */
export const QUALITY_QUERY =
  '("meta-analysis"[pt] OR "systematic review"[pt] OR "randomized controlled trial"[pt]) AND "humans"[mh] AND hasabstract AND english[la] NOT ("retracted publication"[pt] OR "retraction of publication"[pt] OR "comment"[pt] OR "editorial"[pt] OR "letter"[pt] OR "published erratum"[pt] OR "preprint"[pt])'

export const topicQuery = (topic: ResearchTopic) => `${TOPIC_QUERIES[topic]} AND ${QUALITY_QUERY}`

/** Smallest randomized trial kept, when the abstract says how many took part. */
export const MIN_RCT_N = 30
/** Fewest studies a meta-analysis or systematic review must pool, when the abstract says how many. */
export const MIN_POOLED = 3
/** Most new studies kept per topic per run, best first, so a busy day doesn't flood the page. */
export const MAX_PER_TOPIC = 8

export interface Article {
  pmid: string
  title: string
  journal: string
  date: string
  pubTypes: string[]
  /** Abstract sections; `label` is empty in an unstructured abstract. */
  abstract: { label: string; text: string }[]
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

/** Strip inline tags (<i>, <sup>…) and decode XML entities. */
export function xmlText(s: string): string {
  return s
    .replaceAll(/<[^>]+>/g, '')
    .replaceAll(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e: string) => {
      if (e[0] === '#') {
        const code = e[1] === 'x' || e[1] === 'X' ? Number.parseInt(e.slice(2), 16) : Number.parseInt(e.slice(1), 10)
        return Number.isFinite(code) ? String.fromCodePoint(code) : m
      }
      return ENTITIES[e] ?? m
    })
    .replaceAll(/\s+/g, ' ')
    .trim()
}

const first = (block: string, re: RegExp) => re.exec(block)?.[1]
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

/** A PubMed <Year>/<Month>/<Day> group as YYYY-MM-DD; a missing day or month counts as the first. */
function readDate(group: string | undefined): string | null {
  if (!group) return null
  const year = first(group, /<Year>(\d{4})<\/Year>/)
  if (!year) return null
  const m = first(group, /<Month>([^<]+)<\/Month>/) ?? '1'
  const month = /^\d+$/.test(m) ? Number(m) : MONTHS.indexOf(m.slice(0, 3).toLowerCase()) + 1
  const day = Number(first(group, /<Day>(\d+)<\/Day>/) ?? 1)
  if (month < 1 || month > 12 || day < 1 || day > 31) return `${year}-01-01`
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

/** Read the articles out of a PubMed efetch XML answer (`db=pubmed&retmode=xml`). */
export function parseArticles(xml: string): Article[] {
  const out: Article[] = []
  for (const [, block = ''] of xml.matchAll(/<PubmedArticle>([\s\S]*?)<\/PubmedArticle>/g)) {
    const pmid = first(block, /<PMID[^>]*>(\d+)<\/PMID>/)
    const title = xmlText(first(block, /<ArticleTitle[^>]*>([\s\S]*?)<\/ArticleTitle>/) ?? '')
    if (!pmid || !title) continue
    const journal = xmlText(first(block, /<Journal>[\s\S]*?<Title>([\s\S]*?)<\/Title>/) ?? '')
    const date =
      readDate(first(block, /<ArticleDate[^>]*>([\s\S]*?)<\/ArticleDate>/)) ??
      readDate(first(block, /<PubDate>([\s\S]*?)<\/PubDate>/))
    if (!date) continue
    const pubTypes = [...block.matchAll(/<PublicationType[^>]*>([\s\S]*?)<\/PublicationType>/g)].map((m) =>
      xmlText(m[1] ?? ''),
    )
    const abstractBlock = first(block, /<Abstract>([\s\S]*?)<\/Abstract>/) ?? ''
    const abstract = [...abstractBlock.matchAll(/<AbstractText([^>]*)>([\s\S]*?)<\/AbstractText>/g)]
      .map((m) => ({
        label: xmlText(first(m[1] ?? '', /Label="([^"]*)"/) ?? first(m[1] ?? '', /NlmCategory="([^"]*)"/) ?? ''),
        text: xmlText(m[2] ?? ''),
      }))
      .filter((s) => s.text)
    out.push({ pmid, title, journal, date, pubTypes, abstract })
  }
  return out
}

export const abstractText = (a: Article) =>
  a.abstract.map((s) => (s.label ? `${s.label}: ${s.text}` : s.text)).join('\n')

/** The strongest design among the publication types, or null when none is good enough. */
export function designOf(pubTypes: string[]): ResearchPaper['design'] | null {
  const types = new Set(pubTypes.map((t) => t.toLowerCase()))
  if (types.has('meta-analysis')) return 'meta'
  if (types.has('systematic review')) return 'review'
  if (types.has('randomized controlled trial')) return 'rct'
  return null
}

/** Words that can sit between a number and "participants" without it stopping being a head count. */
const SKIP_UNIT = /^(years?|y|yrs?|weeks?|wk|months?|days?|hours?|h|minutes?|min|kg|g|mg|cm|%)$/i
const PEOPLE =
  /^(participants?|patients?|adults?|subjects?|individuals?|men|women|males?|females?|athletes?|people|persons?|volunteers?|children|adolescents?|players?|runners?|cyclists?|students?|survivors?|residents?|infants?|girls?|boys?)$/i
const STUDIES = /^(studies|trials|rcts|articles|papers|cohorts)$/i

/** The largest number in the text followed (within three words) by a word matching `noun`. */
function largestCount(text: string, noun: RegExp): number | undefined {
  const words = text.replaceAll(/[()[\],;:]/g, (c) => (c === ',' ? ',' : ' ')).split(/\s+/)
  let best: number | undefined
  for (let i = 0; i < words.length; i++) {
    const w = words[i] ?? ''
    const m = /^(?:n=)?(\d{1,3}(?:,\d{3})+|\d+)$/i.exec(w)
    if (!m) continue
    const value = Number((m[1] ?? '').replaceAll(',', ''))
    if (!Number.isSafeInteger(value) || value <= 0) continue
    for (let j = i + 1; j <= i + 4 && j < words.length; j++) {
      const next = (words[j] ?? '').replace(/[.]$/, '')
      if (noun.test(next)) {
        best = Math.max(best ?? 0, value)
        break
      }
      if (SKIP_UNIT.test(next) || /\d/.test(next)) break
    }
  }
  return best
}

/** Head count: "n = 120", "120 participants", "1,204 older adults". */
export function participants(text: string): number | undefined {
  const explicit = [...text.matchAll(/\bn\s*=\s*(\d{1,3}(?:,\d{3})+|\d+)/gi)].map((m) =>
    Number((m[1] ?? '').replaceAll(',', '')),
  )
  const counted = largestCount(text, PEOPLE)
  const all = [...explicit, ...(counted === undefined ? [] : [counted])].filter((v) => v > 0)
  return all.length > 0 ? Math.max(...all) : undefined
}

const UNITS = 'one two three four five six seven eight nine'.split(' ')
const TEENS = 'ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ')
const TENS = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ')
/** "Twenty-six studies" → "26 studies": abstracts often spell out the count at the start of a sentence. */
function spelledToDigits(text: string): string {
  return text.replaceAll(
    /\b(?:(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[- ](one|two|three|four|five|six|seven|eight|nine))?|(ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen)|(one|two|three|four|five|six|seven|eight|nine))\b/gi,
    (_m, tens?: string, unit?: string, teen?: string, single?: string) => {
      if (teen) return String(10 + TEENS.indexOf(teen.toLowerCase()))
      if (single) return String(1 + UNITS.indexOf(single.toLowerCase()))
      return String(
        20 + 10 * TENS.indexOf((tens ?? '').toLowerCase()) + (unit ? 1 + UNITS.indexOf(unit.toLowerCase()) : 0),
      )
    },
  )
}

/**
 * Studies pooled, spelled out or in digits. A year is not a count: "searched through June 2026 for interventional
 * studies" once gave a review 2026 studies.
 */
export const studiesPooled = (text: string) =>
  largestCount(spelledToDigits(text).replaceAll(/\b(19|20)\d\d\b/g, 'year'), STUDIES)

/** The abstract's own conclusion: its "Conclusions" section, or the last two sentences of an unstructured one. */
export function conclusionOf(a: Article): string {
  const labelled = a.abstract.filter((s) => /conclu|interpretation|implications/i.test(s.label))
  if (labelled.length > 0) return labelled.map((s) => s.text).join(' ')
  const all = a.abstract.map((s) => s.text).join(' ')
  const sentences = all.match(/[^.!?]+[.!?]+(?=\s|$)/g) ?? [all]
  return sentences
    .slice(-2)
    .map((s) => s.trim())
    .join(' ')
}

/** Titles of weak or not-yet-results papers: protocols, pilot or feasibility trials, secondary or post-hoc analyses. */
const WEAK_TITLE =
  /\b(protocol|rationale|design and methods|baseline characteristics|pilot|feasibility|secondary analysis|post[- ]hoc|exploratory analysis)\b/i
/** Titles of animal or lab studies, which the "Humans" tag can still let through (e.g. a review of rodent studies). */
const ANIMAL_TITLE = /\b(rats?|mice|mouse|murine|rodents?|animal models?|animal studies|preclinical|in vitro)\b/i

export type Candidate = Omit<ResearchPaper, 'summary' | 'card'> & { abstract: string }

/**
 * Turn an article into a study worth keeping, or null: a meta-analysis, systematic review or randomized trial in
 * people with results (not a protocol, pilot, or secondary analysis), a trial with at least MIN_RCT_N people and a
 * review pooling at least MIN_POOLED studies, when the abstract says how many.
 */
export function evaluate(a: Article, topics: ResearchTopic[], added: string): Candidate | null {
  const design = designOf(a.pubTypes)
  if (!design || topics.length === 0) return null
  if (WEAK_TITLE.test(a.title) || ANIMAL_TITLE.test(a.title)) return null
  const text = abstractText(a)
  const n = participants(text)
  if (design === 'rct' && n !== undefined && n < MIN_RCT_N) return null
  const studies = design === 'rct' ? undefined : studiesPooled(text)
  if (studies !== undefined && studies < MIN_POOLED) return null
  const conclusion = conclusionOf(a).slice(0, 4000)
  if (!conclusion) return null
  return {
    pmid: a.pmid,
    added,
    date: a.date,
    title: a.title.slice(0, 1000),
    journal: a.journal.slice(0, 300),
    design,
    topics,
    ...(n === undefined ? {} : { n }),
    ...(studies === undefined ? {} : { studies }),
    conclusion,
    abstract: text,
  }
}

const DESIGN_RANK: Record<ResearchPaper['design'], number> = { meta: 3, review: 2, rct: 1 }

/** Stronger evidence first: meta-analyses, then systematic reviews, then trials; bigger ones first within each. */
export function byStrength(a: Candidate, b: Candidate): number {
  return (
    DESIGN_RANK[b.design] - DESIGN_RANK[a.design] ||
    (b.studies ?? 0) - (a.studies ?? 0) ||
    (b.n ?? 0) - (a.n ?? 0) ||
    a.pmid.localeCompare(b.pmid)
  )
}

/** Keep the strongest, up to `max` per topic: a study is kept while any of its topics still has room. */
export function pickBest(candidates: Candidate[], max = MAX_PER_TOPIC): Candidate[] {
  const counts: Record<ResearchTopic, number> = { nutrition: 0, training: 0, physio: 0 }
  return candidates.toSorted(byStrength).filter((c) => {
    if (!c.topics.some((t) => counts[t] < max)) return false
    for (const t of c.topics) counts[t]++
    return true
  })
}

/* ---------- free AI summary ---------- */

/** One OpenAI-compatible chat service the job can ask for a card. */
export type AiProvider = { name: string; url: string; model: string; key?: string; jsonMode: boolean }

/**
 * The services to ask, in order. Pollinations' free keyless endpoint (text.pollinations.ai) stopped answering in
 * December 2026, and the job had kept every study bare without saying why. The job now asks Cloudflare Workers AI
 * first (free daily allowance, with the Cloudflare token deploy.yml already uses; it needs the token's "Workers AI:
 * Read" permission), then Pollinations with a key when the secret POLLINATIONS_KEY is set, then the free endpoint.
 */
export function aiProviders(env: Record<string, string | undefined>): AiProvider[] {
  const out: AiProvider[] = []
  const account = env['CLOUDFLARE_ACCOUNT_ID']
  const token = env['CLOUDFLARE_API_TOKEN']
  if (account && token) {
    out.push({
      name: 'Workers AI',
      url: `https://api.cloudflare.com/client/v4/accounts/${account}/ai/v1/chat/completions`,
      model: env['RESEARCH_CF_MODEL'] || '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
      key: token,
      jsonMode: false,
    })
  }
  const pollinations = env['POLLINATIONS_KEY']
  if (pollinations) {
    out.push({
      name: 'Pollinations',
      url: 'https://gen.pollinations.ai/v1/chat/completions',
      model: env['RESEARCH_POLLINATIONS_MODEL'] || 'openai',
      key: pollinations,
      jsonMode: true,
    })
  }
  // Pollinations' free, keyless Classic API. Off since mid-December 2026 (Pollinations' own registry says it is
  // switched off while Azure reviews its traffic); still asked last, so the job uses it again once it is back.
  out.push({ name: 'Pollinations free', url: 'https://text.pollinations.ai/openai', model: 'openai', jsonMode: true })
  return out
}

/** A refused request, for the job's log: the status and the start of the body, on one line, with no key in it. */
export const aiRefusal = (provider: AiProvider, status: number, body: string) =>
  `${provider.name} answered ${status}: ${body.replace(/\s+/g, ' ').trim().slice(0, 200)}`.replaceAll(
    provider.key ?? '\u0000',
    '***',
  )

export const SUMMARY_SYSTEM =
  'You explain nutrition, exercise and physiotherapy research to ordinary people. Use only the text you are given. ' +
  'Reply with JSON only: {"quality": "low"|"medium"|"high", "en": {...}, "he": {...}}. "en" is English, "he" is ' +
  'natural Hebrew; each has: "title" (a simple, catchy title of at most 10 words that says what was found, no jargon), ' +
  '"summary" (2 short plain sentences: who was studied and what was done), "conclusion" (1-2 sentences: the main ' +
  'result, with numbers when the abstract gives them), and "why" (one short sentence giving the reason for the ' +
  'quality rating, naming the main weakness). "quality" is how far the result can be trusted, judged strictly, as an ' +
  'evidence reviewer would (risk of bias, GRADE). Start from "medium". "high" only when all of these hold: randomized ' +
  'trials (or a review of randomized trials only) against a real control (placebo, sham or another treatment, not ' +
  'before vs after); trials of at least 100 people, or reviews whose studies average 50 or more; a review names a ' +
  'risk-of-bias tool or GRADE; consistent results (low heterogeneity) with a plausible, not suspiciously large, effect; ' +
  'follow-up long enough to matter. "low" for few people, very short duration, no control group, unclear or weak ' +
  'results, a large effect from small unblinded trials, animal or lab studies, or a likely conflict of interest. You ' +
  'see only the abstract: never assume what it does not say. If "Weak points" are listed, the study is not "high". ' +
  'Do not add advice, do not overstate, and say when the result was small, short-term or uncertain. Both "en" and ' +
  '"he" must have all four fields, none empty. ' +
  'Never put a double quote character inside a text value (write Hebrew abbreviations with ״).'

export function summaryUser(c: Candidate) {
  const weak = weaknesses(c)
  return (
    `Title: ${c.title}\nDesign: ${c.design}${c.n ? `\nPeople: ${c.n}` : ''}${c.studies ? `\nStudies pooled: ${c.studies}` : ''}` +
    `\nJournal: ${c.journal}${weak.length > 0 ? `\nWeak points: ${weak.map((w) => w.en).join('; ')}` : ''}` +
    `\n\nAbstract:\n${c.abstract.slice(0, 6000)}`
  )
}

/* ---------- quality checks without AI ---------- */

/** Trials smaller than this, or reviews whose studies average fewer people, are not rated high. */
export const HIGH_RCT_N = 100
export const HIGH_PER_STUDY = 50
/** Heterogeneity (I²) from which pooled results count as inconsistent. */
export const HIGH_I2 = 50

const BIAS_CHECK =
  /risk[- ]of[- ]bias|\bRoB\b|\bGRADE\b|certainty of (the )?evidence|quality of (the )?evidence|methodological quality|quality assessment|PEDro scale|PEDro score|Newcastle[- ]Ottawa|Jadad|AMSTAR/i
const NON_RANDOM =
  /non[- ]?randomi[sz]ed|quasi[- ]?(experimental|randomi[sz]ed)|observational|uncontrolled|single[- ]arm|pre[- ]?post|before[- ]and[- ]after|cohort stud|interventional studies|case series/i

export type Weakness = { en: string; he: string }

/**
 * Weak points read from the abstract, the way an evidence reviewer downgrades (README → Daily research job): small
 * studies, no risk-of-bias or GRADE check named, non-randomized studies pooled, inconsistent results, short-term
 * results only. A study with any of them is never rated high, whatever the AI says.
 */
export function weaknesses(c: Candidate): Weakness[] {
  const text = c.abstract
  const review = c.design !== 'rct'
  const out: Weakness[] = []
  if (review && c.n !== undefined && c.studies !== undefined && c.n / c.studies < HIGH_PER_STUDY) {
    const each = Math.round(c.n / c.studies)
    out.push({ en: `small studies (about ${each} people each)`, he: `מחקרים קטנים (כ-${each} משתתפים בכל אחד)` })
  }
  if (!review && c.n !== undefined && c.n < HIGH_RCT_N)
    out.push({ en: `a small trial (${c.n} people)`, he: `ניסוי קטן (${c.n} משתתפים)` })
  if (review && NON_RANDOM.test(text))
    out.push({ en: 'may include non-randomized studies', he: 'ייתכן שכולל מחקרים לא אקראיים' })
  if (review && !BIAS_CHECK.test(text))
    out.push({ en: 'no risk-of-bias or GRADE check named', he: 'לא מוזכרת הערכת סיכון להטיה או GRADE' })
  const i2 = [...text.matchAll(/I\s*(?:²|2|\^2)\s*[=:]\s*(\d+(?:\.\d+)?)\s*%/g)].map((m) => Number(m[1]))
  const worst = Math.round(Math.max(0, ...i2))
  if (worst >= HIGH_I2)
    out.push({
      en: `results vary between studies (I² up to ${worst}%)`,
      he: `התוצאות משתנות בין המחקרים (I² עד ${worst}%)`,
    })
  if (/short[- ]term/i.test(text) && !/long[- ]term|medium[- ]term/i.test(text))
    out.push({ en: 'short-term results only', he: 'תוצאות לטווח קצר בלבד' })
  return out
}

/** The card with the code's own bar applied: "high" with any weak point becomes "medium", and says why. */
export function capCard(c: Candidate, card: ResearchCard): ResearchCard {
  const weak = weaknesses(c)
  if (card.quality !== 'high' || weak.length === 0) return card
  const why = (lead: string, parts: string[], tail: string) =>
    `${lead}: ${parts.join('; ')}. ${tail}`.slice(0, CARD_LIMITS.why)
  return {
    quality: 'medium',
    en: {
      ...card.en,
      why: why(
        'Medium, not high',
        weak.map((w) => w.en),
        'Judged from the abstract only.',
      ),
    },
    he: {
      ...card.he,
      why: why(
        'בינונית ולא גבוהה',
        weak.map((w) => w.he),
        'נשפט לפי התקציר בלבד.',
      ),
    },
  }
}

/**
 * The AI sometimes writes a part longer than the page keeps (Hebrew runs long on a big review), which used to throw
 * the whole card away and leave the study bare. Too-long parts are cut at a word with … instead.
 */
export function clipCard(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object') return raw
  const out: Record<string, unknown> = { ...raw }
  for (const lang of ['en', 'he']) {
    const part = out[lang]
    if (!part || typeof part !== 'object') continue
    const clipped: Record<string, unknown> = { ...part }
    for (const [key, max] of Object.entries(CARD_LIMITS)) {
      const v = clipped[key]
      if (typeof v !== 'string' || v.trim().length <= max) continue
      const cut = v.trim().slice(0, max - 1)
      const space = cut.lastIndexOf(' ')
      clipped[key] = `${(space > max / 2 ? cut.slice(0, space) : cut).trimEnd()}…`
    }
    out[lang] = clipped
  }
  return out
}

/**
 * The JSON inside the AI's answer. Hebrew abbreviations carry a straight double quote (מט"א) that the AI sometimes
 * leaves unescaped, which broke the whole answer: a quote between two Hebrew letters is turned into the proper ״.
 */
function readJson(content: string): { ok: true; value: unknown } | { ok: false; why: string } {
  const json = /\{[\s\S]*\}/.exec(content)?.[0]
  if (!json) return { ok: false, why: 'no JSON in the answer' }
  for (const text of [json, json.replace(/(?<=[\u0590-\u05ff])"(?=[\u0590-\u05ff])/g, '\u05f4')]) {
    try {
      return { ok: true, value: JSON.parse(text) }
    } catch {
      // try the repaired text next
    }
  }
  return { ok: false, why: 'the JSON does not parse' }
}

/** Why an AI answer can't be used, for the job's log. */
export function cardProblem(content: string): string {
  const read = readJson(content)
  if (!read.ok) return read.why
  const r = researchCardSchema.safeParse(clipCard(read.value))
  if (!r.success) return r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')
  return 'no Hebrew in the Hebrew part'
}

/** Read the AI's JSON answer; null when it is not usable (bad JSON, wrong shape, or no Hebrew in the Hebrew part). */
export function parseCard(content: string): ResearchCard | null {
  const read = readJson(content)
  if (!read.ok) return null
  const r = researchCardSchema.safeParse(clipCard(read.value))
  if (!r.success) return null
  const { he } = r.data
  return /[\u0590-\u05ff]/.test(he.title + he.summary + he.conclusion + he.why) ? r.data : null
}

/** A study rated "low" by the AI is not stored. One without a rating (the AI failed) passed the filter and is kept. */
export const goodEnough = (card: ResearchCard | null) => card?.quality !== 'low'

/* ---------- storing ---------- */

const sqlString = (s: string) => `'${s.replaceAll("'", "''")}'`

/** The finished study, checked against the same schema the server reads it with. */
export function toPaper(c: Candidate, card: ResearchCard | null): ResearchPaper | null {
  const { abstract: _abstract, ...paper } = c
  const r = researchPaperSchema.safeParse(card ? { ...paper, card: capCard(c, card) } : paper)
  return r.success ? r.data : null
}

/** How long a study stays on the page. */
export const KEEP_DAYS = 365

/** SQL for `wrangler d1 execute --file`: store the new studies, and drop ones older than KEEP_DAYS or rated low. */
export function insertSql(papers: ResearchPaper[]): string {
  const rows = papers.map(
    (p) =>
      `INSERT OR IGNORE INTO research (pmid, added, data) VALUES (${sqlString(p.pmid)}, ${sqlString(p.added)}, ${sqlString(JSON.stringify(p))});`,
  )
  return (
    [
      ...rows,
      `DELETE FROM research WHERE added < date('now', '-${KEEP_DAYS} days');`,
      `DELETE FROM research WHERE json_extract(data, '$.card.quality') = 'low';`,
    ].join('\n') + '\n'
  )
}

/** Studies stored without an AI card (the free AI was busy that day): the ones the job tries again. */
export const UNCARDED_SQL =
  "SELECT pmid, added, data FROM research WHERE json_extract(data, '$.card') IS NULL AND json_extract(data, '$.summary') IS NULL ORDER BY added DESC;"

/** Stored studies rated high: the job checks them again against the code's bar (capCard), which needs no AI. */
export const HIGH_SQL =
  "SELECT pmid, added, data FROM research WHERE json_extract(data, '$.card.quality') = 'high' ORDER BY added DESC;"

/** SQL that gives a stored study its card; a study the AI now rates low is removed, as at the first run. */
export function cardSql(paper: ResearchPaper): string {
  return paper.card?.quality === 'low'
    ? `DELETE FROM research WHERE pmid = ${sqlString(paper.pmid)};\n`
    : `UPDATE research SET data = ${sqlString(JSON.stringify(paper))} WHERE pmid = ${sqlString(paper.pmid)};\n`
}

/** Records when the job last finished, so the page can show it even on a day with nothing new. */
export function finishedSql(at: string): string {
  return `INSERT INTO research_run (id, fetched_at, stage, percent, progress_at) VALUES (1, ${sqlString(at)}, 'done', 100, ${sqlString(at)}) ON CONFLICT (id) DO UPDATE SET fetched_at = excluded.fetched_at, stage = 'done', percent = 100, progress_at = excluded.progress_at;\n`
}

/** Where the running job is, for the bar on the Research page. */
export type JobStage = 'find' | 'write'

export function progressSql(stage: JobStage, percent: number, at: string): string {
  const p = Math.max(0, Math.min(99, Math.round(percent)))
  return `INSERT INTO research_run (id, stage, percent, progress_at) VALUES (1, '${stage}', ${p}, ${sqlString(at)}) ON CONFLICT (id) DO UPDATE SET stage = excluded.stage, percent = excluded.percent, progress_at = excluded.progress_at;\n`
}

/** PMIDs as a SQL list; they are digits only, checked here so nothing else ever reaches the query. */
export function pmidList(pmids: string[]): string {
  return pmids.filter((p) => /^\d{1,10}$/.test(p)).join(', ')
}
