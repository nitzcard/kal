import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import axe from 'axe-core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import App from './App'
import { WELCOMED_KEY } from './components/Welcome'
import { addDays, todayKey } from './lib/date'
import { toastQueue } from './lib/toast'
import { useStore } from './store'
import { fakeServer } from './test/fakeServer'
import type { FoodEntry, Profile } from './types'

// An automated scan of every screen, in both languages. It catches missing names, broken ARIA and structure; it can't
// judge focus order or how a screen reader sounds, and jsdom has no layout, so colour contrast isn't checked here.

const days = Array.from({ length: 30 }, (_, i) => addDays(todayKey(), -i))
const entries: FoodEntry[] = days.map((date, i) => ({
  id: `e${i}`,
  date,
  meal: 'lunch',
  name: 'Salmon',
  kcal: 2000,
  protein: 100,
  carbs: 200,
  fat: 60,
  source: 'manual',
  createdAt: i,
}))
const profile: Profile = {
  sex: 'male',
  birthYear: 1990,
  heightCm: 178,
  activity: 'moderate',
  goal: 'lose',
  rate: 0.5,
  targetWeightKg: 75,
}
const weights = days.map((date, i) => ({ date, kg: 80 + i / 20 }))

async function violations() {
  const result = await axe.run(document.body, { rules: { 'color-contrast': { enabled: false } } })
  return result.violations.map((v) => `${v.id}: ${v.help} → ${v.nodes.map((n) => n.html).join(' | ')}`)
}

beforeEach(() => {
  toastQueue.clear()
  vi.stubGlobal('scrollTo', () => {}) // not implemented in jsdom
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
  localStorage.clear()
  localStorage.setItem(WELCOMED_KEY, '1') // the first-visit welcome has its own tests
  history.replaceState(null, '', '/')
  useStore.setState({ entries: [], weights: [], profile: null, status: 'loading', user: null })
})
afterEach(cleanup)

async function open(path: string, lang: 'en' | 'he') {
  fakeServer({ entries, weights, profile })
  useStore.getState().setSettings({ lang })
  history.replaceState(null, '', path)
  render(<App />)
  await vi.waitFor(() => expect(useStore.getState().status).toBe('ready'))
  await act(() => vi.dynamicImportSettled())
  await screen.findByRole('heading', { level: 1 })
}

describe.each(['en', 'he'] as const)('axe, %s', (lang) => {
  it.each(['diary', 'stats', 'research', 'settings', 'ask'])('%s page', async (page) => {
    await open(`/${page}`, lang)
    expect(await violations()).toEqual([])
  })

  it('sign-in screen', async () => {
    fakeServer().intercept((_, path) => (path === '/api/diary' ? new Response(null, { status: 401 }) : undefined))
    useStore.getState().setSettings({ lang })
    render(<App />)
    await screen.findByRole('textbox')
    expect(await violations()).toEqual([])
  })

  it('first-visit welcome', async () => {
    localStorage.removeItem(WELCOMED_KEY)
    fakeServer().intercept((_, path) => (path === '/api/diary' ? new Response(null, { status: 401 }) : undefined))
    useStore.getState().setSettings({ lang })
    render(<App />)
    await screen.findByRole('dialog')
    expect(await violations()).toEqual([])
  })

  it('add-food sheet, every tab', async () => {
    await open('/diary', lang)
    fireEvent.click(screen.getByRole('button', { name: lang === 'en' ? 'Add food' : 'הוספת מזון' }))
    for (const tab of await screen.findAllByRole('tab')) {
      fireEvent.click(tab)
      expect(await violations()).toEqual([])
    }
  })
})

describe('axe, popups and secondary states', () => {
  const click = (name: string | RegExp) => fireEvent.click(screen.getAllByRole('button', { name })[0]!)

  it('diary calendar', async () => {
    await open('/diary', 'en')
    click(/choose a date/)
    await screen.findByRole('grid')
    expect(await violations()).toEqual([])
  })

  it('weigh-ins on Progress, opened', async () => {
    await open('/stats', 'en')
    click(/^History/)
    await screen.findAllByRole('button', { name: /Delete weigh-in/ })
    expect(await violations()).toEqual([])
  })

  it('read-only food details sheet', async () => {
    await open('/diary', 'en')
    click(/Salmon/)
    const details = await screen.findByRole('dialog', { name: 'Food details' })
    expect(details.querySelector('input, select, [role="combobox"]')).toBeNull()
    expect(screen.queryByRole('button', { name: /Meal/ })).toBeNull()
    expect(await violations()).toEqual([])
  })

  it('online search results and the portion picker', async () => {
    await open('/diary', 'en')
    const api = globalThis.fetch
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) =>
      url.includes('openfoodfacts')
        ? Promise.resolve(
            Response.json({
              hits: [{ code: '1', product_name: 'Oat bar', nutriments: { 'energy-kcal_100g': 400 } }],
            }),
          )
        : url.includes('data.gov.il')
          ? Promise.resolve(Response.json({ result: { records: [] } }))
          : api(url, init),
    )
    click('Add food')
    fireEvent.click(screen.getByRole('tab', { name: 'Search' }))
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'oat' } })
    await screen.findByText('Oat bar', undefined, { timeout: 3000 })
    expect(await violations()).toEqual([])
    click(/Oat bar/)
    expect(await violations()).toEqual([])
  })

  it('toast and confirm dialog', async () => {
    await open('/diary', 'en')
    click(/Salmon/)
    click('Delete')
    await screen.findByRole('button', { name: 'Undo' })
    expect(await violations()).toEqual([])
    fireEvent.click(screen.getByRole('link', { name: 'Settings' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Erase all data' }))
    await screen.findByRole('alertdialog', { name: 'Erase all data' })
    expect(await violations()).toEqual([])
  })

  it.each([
    ['unreachable server', 404],
    ['load error', 500],
  ])('%s screen', async (_, status) => {
    fakeServer().intercept(() => new Response(null, { status }))
    render(<App />)
    await screen.findByRole('button', { name: 'Try again' })
    expect(await violations()).toEqual([])
  })
})

describe('page changes', () => {
  it('move focus to the new page title, lazy pages included', async () => {
    await open('/diary', 'en')
    for (const name of ['Settings', 'Progress']) {
      fireEvent.click(screen.getByRole('link', { name }))
      await vi.waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name })))
    }
  })
})
