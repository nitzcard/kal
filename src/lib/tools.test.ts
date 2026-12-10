import { describe, expect, it } from 'vite-plus/test'
import type { FoodEntry, Profile } from '../types'
import { ALL_TOOLS, READ_ONLY_TOOLS, type Diary, type Ops } from './tools'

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

const profile: Profile = {
  sex: 'male',
  birthYear: 1990,
  heightCm: 180,
  activity: 'light',
  goal: 'lose',
  rate: 0.5,
}

function setup() {
  const diary: Diary = { entries: [e('e1')], weights: [{ date: '2026-12-01', kg: 80 }], profile }
  const log: string[] = []
  const ops: Ops = {
    putEntry: (x) => void log.push(`put ${x.id} ${x.kcal} ${x.meal}`),
    deleteEntry: (id) => void log.push(`delete ${id}`),
    putWeight: (d, kg) => void log.push(`weight ${d} ${kg}`),
    deleteWeight: (d) => void log.push(`unweigh ${d}`),
    putProfile: (p) => void log.push(`profile ${p.goal} ${p.rate}`),
  }
  const run = (name: string, args: unknown) =>
    ALL_TOOLS.find((t) => t.name === name)!.call({ diary, ops, today: '2026-12-02' }, args)
  return { run, log }
}

describe('tools', () => {
  it('read tools change nothing and never include write tools', () => {
    expect(READ_ONLY_TOOLS.every((t) => !t.write && t.annotations.readOnlyHint)).toBe(true)
    expect(ALL_TOOLS.filter((t) => t.write).map((t) => t.name)).toEqual([
      'add_food',
      'update_food',
      'delete_food',
      'log_weight',
      'delete_weight',
      'update_profile',
    ])
  })

  it('reads a slice, with ids to edit by, and uses the caller’s today', async () => {
    const { run } = setup()
    const day = await run('get_day', { date: '2026-12-01' })
    expect(day).toMatchObject({ ok: true, data: { meals: { lunch: [{ id: 'e1', name: 'Rice' }] } } })
    expect(await run('get_day', {})).toMatchObject({ ok: true, data: { date: '2026-12-02' } })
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
    await run('update_profile', { rate: 0.25 })
    expect(log).toEqual([
      'put e1 250 dinner',
      'delete e1',
      'weight 2026-12-02 79.5',
      'unweigh 2026-12-01',
      'profile lose 0.25',
    ])
  })

  it('refuses unknown ids and bad values without writing', async () => {
    const { run, log } = setup()
    expect(await run('update_food', { id: 'nope', kcal: 1 })).toMatchObject({ ok: false })
    expect(await run('delete_food', { id: 'nope' })).toMatchObject({ ok: false })
    expect(await run('delete_weight', { date: '2020-01-01' })).toMatchObject({ ok: false })
    expect(await run('log_weight', { date: '2026-12-02', kg: 5 })).toMatchObject({ ok: false })
    expect(
      await run('add_food', { date: 'x', meal: 'lunch', name: 'a', kcal: 1, protein: 1, carbs: 1, fat: 1 }),
    ).toMatchObject({
      ok: false,
    })
    expect(await run('update_profile', { rate: 9 })).toMatchObject({ ok: false })
    expect(log).toEqual([])
  })
})
