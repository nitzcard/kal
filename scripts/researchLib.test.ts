import { describe, expect, it } from 'vite-plus/test'
import { researchPaperSchema, type ResearchCard } from '../src/schema.ts'
import {
  aiProviders,
  aiRefusal,
  type Article,
  type Candidate,
  conclusionOf,
  designOf,
  evaluate,
  goodEnough,
  finishedSql,
  cardSql,
  insertSql,
  parseArticles,
  parseCard,
  progressSql,
  participants,
  pickBest,
  pmidList,
  studiesPooled,
  summaryUser,
  toPaper,
  topicQuery,
  xmlText,
} from './researchLib.ts'

const XML = `<?xml version="1.0" ?>
<PubmedArticleSet>
<PubmedArticle>
  <MedlineCitation Status="MEDLINE" Owner="NLM">
    <PMID Version="1">40000001</PMID>
    <Article PubModel="Print-Electronic">
      <Journal><ISSN>1234-5678</ISSN><JournalIssue><PubDate><Year>2026</Year><Month>Dec</Month></PubDate></JournalIssue>
        <Title>Journal of Sports &amp; Nutrition</Title></Journal>
      <ArticleTitle>Protein intake and <i>muscle</i> gain: a systematic review and meta-analysis.</ArticleTitle>
      <Abstract>
        <AbstractText Label="BACKGROUND" NlmCategory="BACKGROUND">Protein matters.</AbstractText>
        <AbstractText Label="RESULTS" NlmCategory="RESULTS">We pooled 49 trials with 1,863 participants &lt;65 years.</AbstractText>
        <AbstractText Label="CONCLUSIONS" NlmCategory="CONCLUSIONS">Protein above 1.6 g/kg added little.</AbstractText>
      </Abstract>
      <PublicationTypeList>
        <PublicationType UI="D016428">Journal Article</PublicationType>
        <PublicationType UI="D017418">Meta-Analysis</PublicationType>
        <PublicationType UI="D000078182">Systematic Review</PublicationType>
      </PublicationTypeList>
      <ArticleDate DateType="Electronic"><Year>2026</Year><Month>11</Month><Day>28</Day></ArticleDate>
    </Article>
  </MedlineCitation>
</PubmedArticle>
<PubmedArticle>
  <MedlineCitation><PMID Version="1">40000002</PMID>
    <Article><Journal><JournalIssue><PubDate><Year>2026</Year></PubDate></JournalIssue><Title>Physio J</Title></Journal>
      <ArticleTitle>Small trial.</ArticleTitle>
      <Abstract><AbstractText>Twelve weeks of training in 18 adults aged 70 years. Strength rose. It was safe.</AbstractText></Abstract>
      <PublicationTypeList><PublicationType UI="D016449">Randomized Controlled Trial</PublicationType></PublicationTypeList>
    </Article>
  </MedlineCitation>
</PubmedArticle>
</PubmedArticleSet>`

const article = (over: Partial<Article> = {}): Article => ({
  pmid: '1',
  title: 'A trial',
  journal: 'J',
  date: '2026-12-01',
  pubTypes: ['Randomized Controlled Trial'],
  abstract: [{ label: '', text: 'We randomized 120 adults. Lifting helped.' }],
  ...over,
})

describe('PubMed XML', () => {
  it('reads title, journal, date, types and abstract sections', () => {
    const [a, b] = parseArticles(XML)
    expect(a).toEqual({
      pmid: '40000001',
      title: 'Protein intake and muscle gain: a systematic review and meta-analysis.',
      journal: 'Journal of Sports & Nutrition',
      date: '2026-11-28',
      pubTypes: ['Journal Article', 'Meta-Analysis', 'Systematic Review'],
      abstract: [
        { label: 'BACKGROUND', text: 'Protein matters.' },
        { label: 'RESULTS', text: 'We pooled 49 trials with 1,863 participants <65 years.' },
        { label: 'CONCLUSIONS', text: 'Protein above 1.6 g/kg added little.' },
      ],
    })
    expect(b?.date).toBe('2026-01-01')
    expect(b?.abstract[0]?.label).toBe('')
  })

  it('decodes entities', () => {
    expect(xmlText('a &#x2265; b &#8805; c &amp; <sup>2</sup>')).toBe('a ≥ b ≥ c & 2')
  })
})

describe('quality', () => {
  it('ranks the design', () => {
    expect(designOf(['Journal Article', 'Meta-Analysis', 'Systematic Review'])).toBe('meta')
    expect(designOf(['Systematic Review'])).toBe('review')
    expect(designOf(['Randomized Controlled Trial'])).toBe('rct')
    expect(designOf(['Journal Article', 'Observational Study'])).toBeNull()
  })

  it('counts people and pooled studies, not ages or weeks', () => {
    expect(participants('We pooled 49 trials with 1,863 participants aged 65 years.')).toBe(1863)
    expect(participants('In 24 older adults (n = 30), 12 weeks of training.')).toBe(30)
    expect(participants('Adults aged 65 years women were excluded.')).toBeUndefined()
    expect(participants('No numbers here.')).toBeUndefined()
  })

  it('takes the labelled conclusion, or the last two sentences', () => {
    const [a, b] = parseArticles(XML)
    expect(conclusionOf(a!)).toBe('Protein above 1.6 g/kg added little.')
    expect(conclusionOf(b!)).toBe('Strength rose. It was safe.')
  })

  it('keeps strong designs only, drops small trials and protocols', () => {
    const [meta, small] = parseArticles(XML)
    const kept = evaluate(meta!, ['nutrition', 'training'], '2026-12-05')
    expect(kept).toMatchObject({ design: 'meta', n: 1863, studies: 49, topics: ['nutrition', 'training'] })
    expect(evaluate(small!, ['training'], '2026-12-05')).toBeNull()
    expect(evaluate(article({ title: 'Study protocol for a trial' }), ['physio'], '2026-12-05')).toBeNull()
    expect(evaluate(article({ title: 'Abstract Supplement: Dementia Care.' }), ['nutrition'], '2026-12-05')).toBeNull()
    expect(evaluate(article({ pubTypes: ['Journal Article'] }), ['physio'], '2026-12-05')).toBeNull()
    for (const title of [
      'A pilot randomized trial of squats',
      'Feasibility of home rehab',
      'Secondary analysis of a diet trial',
      'Post-hoc analysis of creatine',
      'Platelet-rich plasma in rats: a meta-analysis',
      'Fasting in mouse models',
      'Exercise in animal models of obesity',
    ])
      expect(evaluate(article({ title }), ['physio'], '2026-12-05')).toBeNull()
    // A review pooling fewer than 3 studies is too thin.
    expect(
      evaluate(
        article({
          pubTypes: ['Systematic Review'],
          abstract: [{ label: '', text: 'We included 2 trials. It helped.' }],
        }),
        ['physio'],
        '2026-12-05',
      ),
    ).toBeNull()
    expect(evaluate(article(), ['physio'], '2026-12-05')).toMatchObject({ design: 'rct', n: 120 })
    // A trial whose size the abstract doesn't give is kept: the design already passed.
    expect(
      evaluate(article({ abstract: [{ label: '', text: 'Lifting helped.' }] }), ['physio'], '2026-12-05'),
    ).toMatchObject({
      design: 'rct',
    })
  })

  it('keeps the strongest few per topic', () => {
    const c = (pmid: string, over: Partial<Candidate>): Candidate => ({
      ...evaluate(article({ pmid }), ['training'], '2026-12-05')!,
      ...over,
    })
    const picked = pickBest(
      [
        c('1', { n: 40 }),
        c('2', { design: 'meta', studies: 10 }),
        c('3', { n: 400 }),
        c('4', { topics: ['physio'] }),
        c('5', { design: 'review', topics: ['training', 'physio'] }),
      ],
      2,
    )
    expect(picked.map((p) => p.pmid)).toEqual(['2', '5', '4'])
  })

  it('every topic query carries the quality bar', () => {
    expect(topicQuery('physio')).toContain('"randomized controlled trial"[pt]')
    expect(topicQuery('nutrition')).toContain('"humans"[mh]')
  })
})

const CARD: ResearchCard = {
  quality: 'high',
  en: {
    title: 'Protein helps a bit',
    summary: 'Adults ate more protein.',
    conclusion: 'They gained more muscle.',
    why: 'Big review.',
  },
  he: {
    title: 'חלבון עוזר מעט',
    summary: 'מבוגרים אכלו יותר חלבון.',
    conclusion: 'הם בנו יותר שריר.',
    why: 'סקירה גדולה.',
  },
}

describe('card', () => {
  it('reads the AI JSON, even wrapped in a code fence', () => {
    expect(parseCard('```json\n' + JSON.stringify(CARD) + '\n```')).toEqual(CARD)
  })

  it('refuses unusable answers', () => {
    expect(parseCard('not json')).toBeNull()
    expect(parseCard('{"quality": "high"}')).toBeNull()
    expect(parseCard(JSON.stringify({ ...CARD, quality: 'great' }))).toBeNull()
    expect(parseCard(JSON.stringify({ ...CARD, he: CARD.en }))).toBeNull()
  })
})

/** PMID 43200482's abstract: a dry needling meta-analysis the AI used to rate high. */
const NEEDLING = article({
  pmid: '43200482',
  title:
    'Efficacy of dry needling for upper trapezius myofascial trigger points: A systematic review and meta-analysis.',
  pubTypes: ['Systematic Review', 'Meta-Analysis'],
  abstract: [
    {
      label: '',
      text:
        'PubMed, Scopus, CENTRAL, ScienceDirect, and PEDro were searched through June 2026 for interventional studies ' +
        'evaluating DN for upper trapezius MTrPs. Subgroup, meta-regression, small-study-effect, and leave-one-out ' +
        'sensitivity analyses were performed.',
    },
    {
      label: '',
      text:
        'Twenty-six studies involving 613 participants were included; 20 contributed to quantitative synthesis. DN ' +
        'reduced VAS (MD, -2.88; 95% CI, -3.14 to -2.61; I2\u202f=\u202f18.00%) and PSV (MD, -3.14; I2\u202f=\u202f64.37%).',
    },
    {
      label: '',
      text: 'DN was associated with short-term clinical improvement. Certainty was greatest for VAS and NDI.',
    },
  ],
})

describe('quality bar without AI', () => {
  it('reads spelled-out study counts and ignores years', () => {
    expect(
      studiesPooled('searched through June 2026 for interventional studies. Twenty-six studies were included'),
    ).toBe(26)
  })

  it('downgrades a high rating to medium and says why, from the abstract alone', () => {
    const c = evaluate(NEEDLING, ['physio'], '2026-12-18')!
    expect(c.studies).toBe(26)
    const card = toPaper(c, { ...CARD, quality: 'high' })!.card!
    expect(card.quality).toBe('medium')
    expect(card.en.why).toBe(
      'Medium, not high: small studies (about 24 people each); may include non-randomized studies; no risk-of-bias or ' +
        'GRADE check named; results vary between studies (I² up to 64%); short-term results only. Judged from the ' +
        'abstract only.',
    )
    expect(card.he.why).toContain('בינונית ולא גבוהה')
    expect(summaryUser(c)).toContain('Weak points: small studies')
  })

  it('keeps high for a large, well-reported trial, and never raises or lowers other ratings', () => {
    const big = evaluate(
      article({ abstract: [{ label: '', text: 'We randomized 400 adults for 2 years. Lifting helped.' }] }),
      ['training'],
      '2026-12-18',
    )!
    expect(toPaper(big, { ...CARD, quality: 'high' })!.card!.quality).toBe('high')
    const small = evaluate(
      article({ abstract: [{ label: '', text: 'We randomized 60 adults. Lifting helped.' }] }),
      ['training'],
      '2026-12-18',
    )!
    expect(toPaper(small, { ...CARD, quality: 'high' })!.card!.en.why).toContain('a small trial (60 people)')
    expect(toPaper(small, { ...CARD, quality: 'low' })!.card!.quality).toBe('low')
    const medium = { ...CARD, quality: 'medium' as const }
    expect(toPaper(small, medium)!.card).toEqual(medium)
  })
})

describe('storing', () => {
  it('builds a paper the server accepts, with or without a summary', () => {
    const c = evaluate(parseArticles(XML)[0]!, ['nutrition'], '2026-12-05')!
    const paper = toPaper(c, CARD)
    expect(researchPaperSchema.safeParse(paper).success).toBe(true)
    expect(paper).not.toHaveProperty('abstract')
    expect(toPaper(c, null)).not.toHaveProperty('card')
  })

  it('escapes quotes in the SQL and prunes old rows', () => {
    const c = evaluate(article({ pmid: '7', title: "Women's strength" }), ['training'], '2026-12-05')!
    const sql = insertSql([toPaper(c, null)!])
    expect(sql).toContain("VALUES ('7', '2026-12-05', '{")
    expect(sql).toContain("Women''s strength")
    expect(sql).toContain("DELETE FROM research WHERE added < date('now', '-365 days');")
    expect(sql).toContain("DELETE FROM research WHERE json_extract(data, '$.card.quality') = 'low';")
  })

  it('gives a stored study its card later, or removes it when the AI rates it low', () => {
    const c = evaluate(article({ pmid: '7', title: "Women's strength" }), ['training'], '2026-12-05')!
    expect(cardSql(toPaper(c, CARD)!)).toMatch(
      /^UPDATE research SET data = '.*Women''s strength.*' WHERE pmid = '7';\n$/,
    )
    expect(cardSql(toPaper(c, { ...CARD, quality: 'low' })!)).toBe("DELETE FROM research WHERE pmid = '7';\n")
  })

  it('keeps a card whose parts are too long by cutting them, instead of dropping the study', () => {
    const part = (conclusion: string) => ({ title: 'T', summary: 'S', conclusion, why: 'W' })
    const long = 'מילה '.repeat(200)
    const card = parseCard(JSON.stringify({ quality: 'high', en: part('ok'), he: part(long) }))!
    expect(card.he.conclusion.length).toBeLessThanOrEqual(500)
    expect(card.he.conclusion.endsWith('…')).toBe(true)
    expect(card.en.conclusion).toBe('ok')
  })

  it('reads an answer whose Hebrew abbreviation has an unescaped quote', () => {
    const bad = JSON.stringify(CARD).replace(CARD.he.title, 'מט"א ' + CARD.he.title)
    const he = bad.replace(/מט\\"א/, 'מט"א')
    expect(parseCard(he)?.he.title).toContain('מט״א')
  })

  it('does not keep a study the AI rated low', () => {
    const text = { title: 'T', summary: 'S', conclusion: 'C', why: 'W' }
    const card = (quality: 'low' | 'medium' | 'high') => ({ quality, en: text, he: text })
    expect(goodEnough(card('low'))).toBe(false)
    expect(goodEnough(card('medium'))).toBe(true)
    expect(goodEnough(card('high'))).toBe(true)
    expect(goodEnough(null)).toBe(true)
  })

  it('records the finish time', () => {
    expect(finishedSql('2026-12-05T03:20:00.000Z')).toContain("VALUES (1, '2026-12-05T03:20:00.000Z', 'done', 100")
  })

  it('writes the progress, never reaching 100 before the job is finished', () => {
    expect(progressSql('write', 52.4, '2026-12-05T03:20:00.000Z')).toContain("'write', 52, '2026-12-05T03:20:00.000Z'")
    expect(progressSql('write', 100, '2026-12-05T03:20:00.000Z')).toContain("'write', 99,")
    expect(finishedSql('2026-12-05T03:20:00.000Z')).toContain("'done', 100")
  })

  it('lets only digits into the PMID list', () => {
    expect(pmidList(['1', '22', "3'); DROP TABLE research; --"])).toBe('1, 22')
  })
})

describe('AI services for the research job', () => {
  it('asks Workers AI with the Cloudflare secrets, Pollinations with a key, then the free endpoint', () => {
    const free = 'https://text.pollinations.ai/openai'
    expect(aiProviders({}).map((p) => p.url)).toEqual([free])
    const all = aiProviders({ CLOUDFLARE_ACCOUNT_ID: 'acc', CLOUDFLARE_API_TOKEN: 'tok', POLLINATIONS_KEY: 'sk_x' })
    expect(all.map((p) => p.name)).toEqual(['Workers AI', 'Pollinations', 'Pollinations free'])
    expect(all[0]?.url).toBe('https://api.cloudflare.com/client/v4/accounts/acc/ai/v1/chat/completions')
    expect(all[0]?.key).toBe('tok')
    expect(all[2]?.key).toBeUndefined()
    expect(aiProviders({ POLLINATIONS_KEY: 'sk_x' }).map((p) => p.url)).toEqual([
      'https://gen.pollinations.ai/v1/chat/completions',
      free,
    ])
  })

  it('logs why a service refused, on one line, without the key', () => {
    const [p] = aiProviders({ CLOUDFLARE_ACCOUNT_ID: 'acc', CLOUDFLARE_API_TOKEN: 'secret-token' })
    if (!p) throw new Error('no provider')
    expect(aiRefusal(p, 401, '{"error":\n "bad token secret-token"}')).toBe(
      'Workers AI answered 401: {"error": "bad token ***"}',
    )
    expect(aiRefusal(p, 500, 'x'.repeat(500)).length).toBeLessThan(240)
  })
})
