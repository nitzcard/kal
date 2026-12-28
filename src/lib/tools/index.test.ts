import { describe, expect, it } from 'vite-plus/test'
import type { ResearchPaper } from '../../schema'
import type { FoodEntry, Profile } from '../../types'
import { ALL_TOOLS, READ_ONLY_TOOLS, type Diary, type Ops } from '.'

const e = (id: string, over: Partial<FoodEntry> = {}): FoodEntry => ({
  id,
  date: '2026-12-01',
  meal: 'lunch',
  name: 'Rice',
  source: 'manual',
  createdAt: 1,
  kcal: 200,
  protein: 4,
  carbs: 44,
  fat: 1,
  ...over,
})

const paper = (pmid: string, over: Partial<ResearchPaper> = {}): ResearchPaper => ({
  pmid,
  added: '2026-12-01',
  date: '2026-11-01',
  title: 'A trial',
  journal: 'J',
  design: 'rct',
  topics: ['nutrition'],
  conclusion: 'It helped.',
  ...over,
})

const profile: Profile = {
  sex: 'male',
  birthYear: 1990,
  heightCm: 180,
  activity: 'light',
  goal: 'lose',
  rate: 0.5,
}

function setup() {
  const diary: Diary = {
    entries: [e('e1')],
    weights: [{ date: '2026-12-01', kg: 80 }],
    profile,
    notes: [
      { date: '2026-11-20', text: 'Very hungry, coped' },
      { date: '2026-12-01', text: 'Not hungry at all' },
    ],
  }
  const log: string[] = []
  const ops: Ops = {
    putEntry: (x) => void log.push(`put ${x.id} ${x.kcal} ${x.meal}`),
    deleteEntry: (id) => void log.push(`delete ${id}`),
    putWeight: (d, kg) => void log.push(`weight ${d} ${kg}`),
    deleteWeight: (d) => void log.push(`unweigh ${d}`),
    putProfile: (p) => void log.push(`profile ${p.goal} ${p.rate}`),
    feedback: async (message) => {
      log.push(message)
      return 42
    },
    putNote: (d, text) => void log.push(`note ${d} ${text}`),
  }
  const run = (name: string, args: unknown) =>
    ALL_TOOLS.find((t) => t.name === name)!.call({ diary, ops, today: '2026-12-02' }, args)
  return { run, log, diary, ops }
}

describe('tools', () => {
  it('requires confirmation and a valid feedback message', async () => {
    const { run, log } = setup()
    for (const args of [
      { message: 'idea' },
      { message: ' ', confirmed: true },
      { message: 'x'.repeat(2001), confirmed: true },
    ])
      expect((await run('send_feedback', args)).ok).toBe(false)
    expect(await run('send_feedback', { message: ' idea ', confirmed: true })).toEqual({
      ok: true,
      data: { issue: 42 },
    })
    expect(log).toEqual(['idea'])
  })
  it('read tools change nothing and never include write tools', () => {
    expect(READ_ONLY_TOOLS.every((t) => !t.write && t.annotations.readOnlyHint)).toBe(true)
    expect(ALL_TOOLS.filter((t) => t.write).map((t) => t.name)).toEqual([
      'add_food',
      'update_food',
      'delete_food',
      'log_weight',
      'delete_weight',
      'set_day_thoughts',
      'update_profile',
      'send_feedback',
    ])
  })

  it('reads a slice, with ids to edit by, and uses the caller’s today', async () => {
    const { run } = setup()
    const day = await run('get_day', { date: '2026-12-01' })
    expect(day).toMatchObject({ ok: true, data: { meals: { lunch: [{ id: 'e1', name: 'Rice' }] } } })
    expect(await run('get_day', {})).toMatchObject({ ok: true, data: { date: '2026-12-02' } })
  })

  it('reads the Thoughts for the day of a day and of a period, and writes them', async () => {
    const { run, log } = setup()
    expect(await run('get_day', { date: '2026-12-01' })).toMatchObject({
      data: { thoughtsForTheDay: 'Not hungry at all' },
    })
    expect(await run('get_day', { date: '2026-11-30' })).toMatchObject({ data: { thoughtsForTheDay: null } })
    expect(await run('get_period', { from: '2026-11-01', to: '2026-12-01' })).toMatchObject({
      data: {
        thoughtsForTheDay: [
          { date: '2026-11-20', text: 'Very hungry, coped' },
          { date: '2026-12-01', text: 'Not hungry at all' },
        ],
      },
    })
    expect(await run('get_period', { from: '2026-11-25', to: '2026-12-01' })).toMatchObject({
      data: { thoughtsForTheDay: [{ date: '2026-12-01', text: 'Not hungry at all' }] },
    })
    expect(await run('set_day_thoughts', { date: '2026-12-02', text: ' רעב בערב ' })).toMatchObject({
      ok: true,
      data: { date: '2026-12-02', text: 'רעב בערב' },
    })
    expect(await run('set_day_thoughts', { date: '2026-12-01', text: '' })).toMatchObject({
      data: { deleted: '2026-12-01' },
    })
    expect(await run('set_day_thoughts', { date: '2026-12-01', text: 'x'.repeat(10_001) })).toMatchObject({ ok: false })
    expect(log).toEqual(['note 2026-12-02 רעב בערב', 'note 2026-12-01 '])
  })

  it('edits, moves and deletes by id, keeping what was not given', async () => {
    const { run, log } = setup()
    expect(await run('update_food', { id: 'e1', kcal: 250, meal: 'dinner' })).toMatchObject({
      ok: true,
      data: { name: 'Rice', kcal: 250, meal: 'dinner' },
    })
    await run('delete_food', { id: 'e1' })
    await run('log_weight', { date: '2026-12-02', kg: 79.5 })
    await run('delete_weight', { date: '2026-12-01' })
    await run('update_profile', { goal: 'gain' })
    expect(log).toEqual([
      'put e1 250 dinner',
      'delete e1',
      'weight 2026-12-02 79.5',
      'unweigh 2026-12-01',
      'profile gain 0.5',
    ])
  })

  it('refuses unknown ids and bad values without writing', async () => {
    const { run, log } = setup()
    expect(await run('update_food', { id: 'nope', kcal: 1 })).toMatchObject({ ok: false })
    expect(await run('delete_food', { id: 'nope' })).toMatchObject({ ok: false })
    expect(await run('delete_weight', { date: '2020-01-01' })).toMatchObject({ ok: false })
    expect(await run('log_weight', { date: '2026-12-02', kg: 5 })).toMatchObject({ ok: false })
    expect(await run('log_weight', { date: '2026-12-02', kg: 450 })).toMatchObject({ ok: false })
    expect(
      await run('add_food', { date: 'x', meal: 'lunch', name: 'a', kcal: 1, protein: 1, carbs: 1, fat: 1 }),
    ).toMatchObject({
      ok: false,
    })
    expect(await run('update_profile', { heightCm: 9 })).toMatchObject({ ok: false })
    expect(await run('get_period', { from: '2026-12-02', to: '2026-12-01' })).toMatchObject({ ok: false })
    expect(await run('get_period', { from: '2000-01-01', to: '2026-12-01' })).toMatchObject({ ok: false })
    expect(await run('get_period', { from: '2016-12-04', to: '2026-12-01' })).not.toMatchObject({ ok: false })
    expect(log).toEqual([])
  })

  it('finds studies by words, topic and design, and reads one in full', async () => {
    const research = () => [
      paper('1', {
        title: 'High protein diets',
        card: {
          quality: 'high',
          en: { title: 'More protein, more muscle', summary: 'S', conclusion: 'Protein helped.', why: 'Big.' },
          he: { title: 'חלבון', summary: 'ס', conclusion: 'עזר', why: 'גדול' },
        },
      }),
      paper('2', { title: 'Squats and knees', design: 'meta', topics: ['training', 'physio'] }),
    ]
    const call = (name: string, args: unknown) =>
      READ_ONLY_TOOLS.find((t) => t.name === name)!.call({ diary: setup().diary, ops: setup().ops, research }, args)
    const data = async (name: string, args: unknown) => {
      const r = await call(name, args)
      if (!r.ok) throw new Error(r.error)
      return r.data
    }
    expect(await data('find_studies', { query: 'MUSCLE protein' })).toEqual({
      total: 1,
      of: 2,
      studies: [expect.objectContaining({ pmid: '1', title: 'More protein, more muscle', quality: 'high' })],
    })
    expect(await data('find_studies', { query: 'חלבון' })).toMatchObject({ total: 1 })
    expect(await data('find_studies', { topic: 'physio', design: 'meta' })).toMatchObject({
      studies: [{ pmid: '2', conclusion: 'It helped.', url: 'https://pubmed.ncbi.nlm.nih.gov/2/' }],
    })
    expect(await data('find_studies', { limit: 1 })).toMatchObject({ total: 2, studies: [{ pmid: '1' }] })
    expect(await data('get_study', { pmid: '2' })).toMatchObject({ title: 'Squats and knees' })
    expect(await call('get_study', { pmid: '9' })).toMatchObject({ ok: false })
    expect(await call('get_study', { pmid: 'x' })).toMatchObject({ ok: false })
    // Without a source of studies (no research loader), the tools say so instead of failing silently.
    expect(await setup().run('find_studies', {})).toEqual({ ok: false, error: 'Studies are not available here' })
  })
})
