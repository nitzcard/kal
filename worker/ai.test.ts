// @vitest-environment node
import { describe, expect, it, vi } from 'vite-plus/test'
import { freeChat, FREE_MODEL, MAX_PROMPT_CHARS, readMessages, type AiBinding } from './ai'
import { mendResearch } from './mend'
import { memoryD1 } from './test/memoryD1'

type Run = (model: string, inputs: Record<string, unknown>) => Promise<unknown>
const ai = (answer: (inputs: Record<string, unknown>) => unknown) => {
  const run = vi.fn<Run>(async (_model, inputs) => answer(inputs))
  const binding: AiBinding = { run }
  return Object.assign(binding, { run })
}

const streamOf = (...lines: string[]) =>
  new ReadableStream<Uint8Array>({
    start(c) {
      // Split mid-line, as the network does.
      const all = new TextEncoder().encode(lines.join(''))
      c.enqueue(all.slice(0, 7))
      c.enqueue(all.slice(7))
      c.close()
    },
  })

describe('free AI (/api/ai)', () => {
  it("takes the app's chat and estimate requests as plain text", () => {
    expect(readMessages({ messages: [{ role: 'user', content: 'hi' }], stream: true })).toEqual({
      messages: [{ role: 'user', content: 'hi' }],
      stream: true,
    })
    const estimate = { messages: [{ role: 'user', content: [{ type: 'text', text: '2 eggs' }] }], model: 'free' }
    expect(readMessages(estimate)?.messages).toEqual([{ role: 'user', content: '2 eggs' }])
    expect(readMessages({ messages: [{ role: 'user', content: [{ type: 'image_url' }] }] })).toBeNull()
    expect(readMessages({ messages: [] })).toBeNull()
    expect(readMessages({ messages: [{ role: 'user', content: 'x'.repeat(MAX_PROMPT_CHARS + 1) }] })).toBeNull()
  })

  it('answers in the OpenAI shape the app reads', async () => {
    const binding = ai(() => ({ response: '{"items":[]}' }))
    const res = await freeChat(binding, { messages: [{ role: 'user', content: '2 eggs' }] })
    expect(await res.json()).toEqual({
      choices: [{ index: 0, message: { role: 'assistant', content: '{"items":[]}' } }],
    })
    expect(binding.run.mock.calls[0]?.[0]).toBe(FREE_MODEL)
  })

  it('streams Workers AI tokens as OpenAI chunks', async () => {
    const binding = ai(() => streamOf('data: {"response":"שלו"}\n\n', 'data: {"response":"ם"}\n\n', 'data: [DONE]\n\n'))
    const res = await freeChat(binding, { messages: [{ role: 'user', content: 'hi' }], stream: true })
    expect(res.headers.get('Content-Type')).toBe('text/event-stream')
    const text = await res.text()
    const parts = text
      .split('\n\n')
      .filter((l) => l.startsWith('data: {'))
      .map((l) => JSON.parse(l.slice(6)).choices[0].delta.content)
    expect(parts.join('')).toBe('שלום')
    expect(text.trimEnd().endsWith('data: [DONE]')).toBe(true)
  })

  it("says busy (429) when today's free allowance is used up", async () => {
    const binding = ai(() => {
      throw new Error('4006: you have used up your daily free allocation of 10,000 neurons')
    })
    const res = await freeChat(binding, { messages: [{ role: 'user', content: 'hi' }] })
    expect(res.status).toBe(429)
    expect((await freeChat(undefined, {})).status).toBe(503)
  })
})

const CARD = {
  quality: 'high',
  en: { title: 'Protein helps', summary: 'Adults ate protein.', conclusion: 'More muscle.', why: 'Big review.' },
  he: { title: 'חלבון עוזר', summary: 'מבוגרים אכלו חלבון.', conclusion: 'יותר שריר.', why: 'סקירה גדולה.' },
}

const XML = (pmid: string) => `<PubmedArticleSet><PubmedArticle><MedlineCitation><PMID Version="1">${pmid}</PMID>
  <Article><Journal><JournalIssue><PubDate><Year>2026</Year></PubDate></JournalIssue><Title>J</Title></Journal>
    <ArticleTitle>Protein and muscle: a meta-analysis.</ArticleTitle>
    <Abstract><AbstractText>We pooled 20 trials with 900 participants. Protein helped.</AbstractText></Abstract>
    <PublicationTypeList><PublicationType UI="D017418">Meta-Analysis</PublicationType></PublicationTypeList>
  </Article></MedlineCitation></PubmedArticle></PubmedArticleSet>`

describe('research mend (cron)', () => {
  it('gives a bare stored study its English and Hebrew card', async () => {
    const { d1, sqlite } = memoryD1()
    const bare = {
      pmid: '41000001',
      added: '2026-12-17',
      date: '2026-12-10',
      title: 'Protein and muscle: a meta-analysis.',
      journal: 'J',
      design: 'meta',
      topics: ['nutrition'],
      studies: 20,
      conclusion: 'Protein helped.',
    }
    sqlite
      .prepare('INSERT INTO research (pmid, added, data) VALUES (?, ?, ?)')
      .run(bare.pmid, bare.added, JSON.stringify(bare))
    // The first answer is broken JSON; the second try is told why and works.
    let calls = 0
    const binding = ai(() => ({ response: calls++ === 0 ? '{"quality": "high", "en": {' : JSON.stringify(CARD) }))
    const fetchPubmed = vi.fn<(pmids: string[]) => Promise<string>>(async () => XML(bare.pmid))
    expect(await mendResearch({ DB: d1, AI: binding }, 4, fetchPubmed)).toBe(1)
    expect(fetchPubmed).toHaveBeenCalledWith([bare.pmid])
    const row = sqlite.prepare('SELECT data FROM research WHERE pmid = ?').get(bare.pmid)
    expect(JSON.parse(String(row?.['data'])).card.he.title).toBe('חלבון עוזר')
    // Nothing bare is left, so the next run asks nobody.
    expect(await mendResearch({ DB: d1, AI: binding }, 4, fetchPubmed)).toBe(0)
    expect(fetchPubmed).toHaveBeenCalledTimes(1)
  })

  it('removes a bare study that no longer passes the quality bar, and keeps one PubMed did not return', async () => {
    const { d1, sqlite } = memoryD1()
    const bare = (pmid: string, title: string) => ({
      pmid,
      added: '2026-12-17',
      date: '2026-12-10',
      title,
      journal: 'J',
      design: 'meta',
      topics: ['nutrition'],
      conclusion: 'x',
    })
    for (const p of [bare('41000002', 'Rats and protein: a meta-analysis.'), bare('41000003', 'Not returned.')])
      sqlite
        .prepare('INSERT INTO research (pmid, added, data) VALUES (?, ?, ?)')
        .run(p.pmid, p.added, JSON.stringify(p))
    // 41000002 comes back from PubMed as an animal study (dropped by the title filter); 41000003 is absent.
    const xml = XML('41000002').replace('Protein and muscle: a meta-analysis.', 'Rats and protein: a meta-analysis.')
    const binding = ai(() => ({ response: JSON.stringify(CARD) }))
    await mendResearch({ DB: d1, AI: binding }, 4, async () => xml)
    const left = sqlite
      .prepare('SELECT pmid FROM research')
      .all()
      .map((r) => r['pmid'])
    expect(left).toEqual(['41000003'])
    expect(binding.run).not.toHaveBeenCalled()
  })

  it('moves a study the AI keeps failing on to the back, notes why, and stops when the allowance is used up', async () => {
    const { d1, sqlite } = memoryD1()
    const bare = (pmid: string, added: string) => ({
      pmid,
      added,
      date: '2026-12-10',
      title: 'Protein and muscle: a meta-analysis.',
      journal: 'J',
      design: 'meta',
      topics: ['nutrition'],
      studies: 20,
      conclusion: 'x',
    })
    for (const p of [bare('41000010', '2026-12-18'), bare('41000011', '2026-12-17')])
      sqlite
        .prepare('INSERT INTO research (pmid, added, data) VALUES (?, ?, ?)')
        .run(p.pmid, p.added, JSON.stringify(p))
    const xml = async (pmids: string[]) =>
      `<PubmedArticleSet>${pmids.map((id) => XML(id).replace(/<\/?PubmedArticleSet>/g, '')).join('')}</PubmedArticleSet>`
    // The newest one gets an answer that is never usable.
    const broken = ai(() => ({ response: 'no JSON here' }))
    expect(await mendResearch({ DB: d1, AI: broken }, 1, xml)).toBe(0)
    const run = sqlite.prepare('SELECT mend_note FROM research_run WHERE id = 1').get()
    expect(String(run?.['mend_note'])).toMatch(/^0 of 1 mended; 41000010: unusable answer/)
    // The next run tries the other one first.
    const asked: string[] = []
    const fetchPubmed = async (pmids: string[]) => {
      asked.push(...pmids)
      return xml(pmids)
    }
    expect(await mendResearch({ DB: d1, AI: ai(() => ({ response: JSON.stringify(CARD) })) }, 1, fetchPubmed)).toBe(1)
    expect(asked).toEqual(['41000011'])
    // Out of today's allowance: noted, and the study is not counted as failed.
    const busy = ai(() => {
      throw new Error('4006: you have used up your daily free allocation of 10,000 neurons')
    })
    expect(await mendResearch({ DB: d1, AI: busy }, 4, xml)).toBe(0)
    const after = sqlite.prepare('SELECT mend_tries FROM research WHERE pmid = ?').get('41000010')
    expect(after?.['mend_tries']).toBe(1)
    const res = await (await import('./db')).loadResearchRun(d1)
    expect(res.mend?.note).toMatch(/AI busy: 4006/)
  })
})
