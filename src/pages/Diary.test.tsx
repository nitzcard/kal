import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { useStore } from '../store'
import { toastQueue } from '../lib/toast'
import type { FoodEntry } from '../types'
import { addDays, todayKey } from '../lib/date'
import Diary from './Diary'

const dayBody = () => {
  const el = document.querySelector('.day-body')
  if (!el) throw new Error('.day-body not rendered')
  return el
}

beforeEach(() => {
  localStorage.clear()
  useStore.setState({ entries: [], weights: [], profile: null })
  useStore.getState().setSettings({ lang: 'en' })
})
afterEach(cleanup)

const renderDiary = (date: string, setDate = vi.fn<(d: string) => void>()) => {
  render(<Diary date={date} setDate={setDate} goSettings={() => {}} />)
  return setDate
}

describe('Diary day navigation', () => {
  it('shows a Today button on past days that jumps back to today', () => {
    const today = todayKey()
    const setDate = renderDiary(addDays(today, -3))
    fireEvent.click(screen.getByRole('button', { name: 'Back to today' }))
    expect(setDate).toHaveBeenCalledWith(today)
  })

  it('hides the Today button when already on today', () => {
    renderDiary(todayKey())
    expect(screen.queryByRole('button', { name: 'Back to today' })).toBeNull()
  })

  it('moves one day back and forward from the arrows', () => {
    const today = todayKey()
    const setDate = renderDiary(addDays(today, -2))
    fireEvent.click(screen.getByRole('button', { name: 'Previous day' }))
    expect(setDate).toHaveBeenLastCalledWith(addDays(today, -3))
    fireEvent.click(screen.getByRole('button', { name: 'Next day' }))
    expect(setDate).toHaveBeenLastCalledWith(addDays(today, -1))
  })

  it('disables next day on today so the future is unreachable', () => {
    renderDiary(todayKey())
    expect(screen.getByRole('button', { name: 'Next day' })).toHaveProperty('disabled', true)
  })

  it('picks a day from the calendar, where future days are disabled', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 5, 15, 12) })
    const setDate = renderDiary('2026-06-14')
    const day = (d: number) => screen.getByRole('button', { name: new RegExp(`June ${d}, 2026`) })
    fireEvent.click(screen.getByRole('button', { name: /choose a date/ }))
    expect(day(16).getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(day(15))
    expect(setDate).toHaveBeenCalledWith('2026-06-15')
    vi.useRealTimers()
  })

  it('steps a day when swiping horizontally, and ignores vertical scrolls', () => {
    const today = todayKey()
    const setDate = renderDiary(addDays(today, -2))
    const body = dayBody()
    const swipe = (fromX: number, toX: number, toY = 0) => {
      fireEvent.touchStart(body, { touches: [{ clientX: fromX, clientY: 100 }] })
      fireEvent.touchEnd(body, { changedTouches: [{ clientX: toX, clientY: 100 + toY }] })
    }
    swipe(250, 100) // left: forward in LTR
    expect(setDate).toHaveBeenLastCalledWith(addDays(today, -1))
    swipe(100, 250) // right: back
    expect(setDate).toHaveBeenLastCalledWith(addDays(today, -3))
    const calls = setDate.mock.calls.length
    swipe(250, 100, 200) // mostly vertical: scroll, not a day change
    expect(setDate.mock.calls.length).toBe(calls)
  })

  it('never swipes past today', () => {
    const today = todayKey()
    const setDate = renderDiary(today)
    const body = dayBody()
    fireEvent.touchStart(body, { touches: [{ clientX: 250, clientY: 100 }] })
    fireEvent.touchEnd(body, { changedTouches: [{ clientX: 100, clientY: 100 }] })
    expect(setDate).not.toHaveBeenCalled()
  })
})

const entry = (date: string, over: Partial<FoodEntry> = {}): FoodEntry => ({
  id: `e-${date}-${over.name ?? 'x'}`,
  date,
  meal: 'dinner',
  name: 'Salmon',
  kcal: 500,
  protein: 30,
  carbs: 20,
  fat: 15,
  source: 'manual',
  createdAt: 1,
  ...over,
})

describe('Diary meals', () => {
  beforeEach(() => toastQueue.clear())

  it('offers copying a meal from yesterday only when yesterday had it, and undoes the copy', () => {
    const today = todayKey()
    useStore.setState({ entries: [entry(addDays(today, -1))] })
    renderDiary(today)
    // Only dinner was logged yesterday.
    const copy = screen.getAllByRole('button', { name: /Same as yesterday/ })
    expect(copy).toHaveLength(1)
    fireEvent.click(copy[0]!)
    expect(useStore.getState().entries.filter((e) => e.date === today)).toHaveLength(1)
    toastQueue.visibleToasts[0]?.content.action?.run()
    expect(useStore.getState().entries.filter((e) => e.date === today)).toHaveLength(0)
  })

  it('opens the add sheet from an empty meal row', () => {
    renderDiary(todayKey())
    fireEvent.click(screen.getByRole('button', { name: 'Add to lunch' }))
    expect(screen.getByRole('dialog')).toBeTruthy()
  })

  it('keeps the add sheet open after adding, ready for the next food', () => {
    renderDiary(todayKey())
    fireEvent.click(screen.getByRole('button', { name: 'Add to lunch' }))
    fireEvent.click(screen.getByRole('tab', { name: 'Manual' }))
    for (const name of ['Apple', 'Pear']) {
      fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), { target: { value: name } })
      fireEvent.change(screen.getByRole('textbox', { name: /Calories/ }), { target: { value: '50' } })
      fireEvent.blur(screen.getByRole('textbox', { name: /Calories/ }))
      fireEvent.click(screen.getByRole('button', { name: 'Save' }))
      expect(screen.getByRole('dialog')).toBeTruthy()
      expect(screen.getByText(`✓ Added ${name}`)).toBeTruthy()
    }
    expect(useStore.getState().entries.map((e) => e.name)).toEqual(['Apple', 'Pear'])
  })

  it('undoes the last food from the add sheet and closes it with Done', () => {
    useStore.setState({ entries: [entry(addDays(todayKey(), -1))] })
    renderDiary(todayKey())
    fireEvent.click(screen.getByRole('button', { name: 'Add to lunch' }))
    fireEvent.click(screen.getByRole('tab', { name: 'Recent' }))
    fireEvent.click(screen.getByRole('button', { name: /Salmon/ }))
    expect(useStore.getState().entries).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(useStore.getState().entries).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: /Salmon/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('searches Open Food Facts by itself when nothing built in or in Tzameret matches', async () => {
    vi.useFakeTimers()
    const href = (u: unknown) => (typeof u === 'string' ? u : u instanceof URL ? u.href : '')
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) =>
      href(url).includes('data.gov.il') && href(url).includes('q=humus')
        ? Response.json({
            result: { records: [{ Code: 1640, english_name: 'Salad, humus, homemade', food_energy: 269 }] },
          })
        : Response.json({ hits: [], result: { records: [] } }),
    )
    const offCalls = () => spy.mock.calls.filter(([url]) => href(url).includes('openfoodfacts')).length
    renderDiary(todayKey())
    fireEvent.click(screen.getByRole('button', { name: 'Add to lunch' }))
    fireEvent.click(screen.getByRole('tab', { name: 'Search' }))
    const box = screen.getByRole('searchbox')
    fireEvent.change(box, { target: { value: 'banana' } })
    await act(() => vi.advanceTimersByTimeAsync(2000))
    expect(offCalls()).toBe(0)
    fireEvent.change(box, { target: { value: 'hummus' } })
    await act(() => vi.advanceTimersByTimeAsync(2000))
    expect(screen.getByRole('heading', { name: 'Ministry of Health' })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Salad, humus, homemade/ })).toBeTruthy()
    expect(offCalls()).toBe(0)
    fireEvent.change(box, { target: { value: 'zzqx' } })
    await act(() => vi.advanceTimersByTimeAsync(2000))
    expect(offCalls()).toBe(1)
    spy.mockRestore()
    vi.useRealTimers()
  })

  it('offers Tzameret portions and logs the chosen one', async () => {
    const href = (u: unknown) => (typeof u === 'string' ? u : u instanceof URL ? u.href : '')
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) =>
      Response.json(
        href(url).includes('filters=')
          ? {
              result: {
                records: [
                  { mida: '300', mishkal: '38' },
                  { mida: '700', mishkal: '1' },
                ],
              },
            }
          : { result: { records: [{ Code: 1640, english_name: 'Salad, humus, homemade', food_energy: 200 }] } },
      ),
    )
    renderDiary(todayKey())
    fireEvent.click(screen.getByRole('button', { name: 'Add to lunch' }))
    fireEvent.click(screen.getByRole('tab', { name: 'Search' }))
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'humus' } })
    fireEvent.click(await screen.findByRole('button', { name: /Salad, humus, homemade/ }, { timeout: 3000 }))
    expect((await screen.findByRole('radio', { name: 'tbsp · 38 g' })).getAttribute('aria-checked')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    const added = useStore.getState().entries.at(-1)
    expect(added?.amount).toBe('1 tbsp (38 g)')
    expect(added?.kcal).toBeCloseTo(76)
    spy.mockRestore()
  })

  it('restores a deleted entry from the Undo toast', () => {
    const today = todayKey()
    const original = entry(today)
    useStore.setState({ entries: [original] })
    renderDiary(today)
    fireEvent.click(screen.getByRole('button', { name: /Salmon/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(useStore.getState().entries).toHaveLength(0)
    expect(toastQueue.visibleToasts[0]?.content.text).toBe('Deleted Salmon')
    toastQueue.visibleToasts[0]?.content.action?.run()
    expect(useStore.getState().entries).toEqual([original])
  })
})

describe('Diary summary', () => {
  const profile = { sex: 'male', birthYear: 1990, heightCm: 178, activity: 'moderate', rate: 0.5 } as const

  it('shows TDEE when it differs from the target', () => {
    useStore.setState({ profile: { ...profile, goal: 'lose' }, weights: [{ date: todayKey(), kg: 78 }] })
    renderDiary(todayKey())
    expect(screen.queryByText('TDEE')).toBeTruthy()
  })

  it('hides TDEE when it equals the target', () => {
    useStore.setState({ profile: { ...profile, goal: 'maintain' }, weights: [{ date: todayKey(), kg: 78 }] })
    renderDiary(todayKey())
    expect(screen.queryByText('TDEE')).toBeNull()
  })
})
