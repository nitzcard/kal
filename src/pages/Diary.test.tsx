import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { useStore } from '../store'
import { toastQueue } from '../lib/toast'
import type { FoodEntry } from '../types'
import { addDays, todayKey } from '../lib/date'
import Diary from './Diary'

const dayBody = () => {
  const el = document.querySelector<HTMLElement>('.day-body')
  if (!el) throw new Error('.day-body not rendered')
  return el
}

beforeEach(() => {
  localStorage.clear()
  useStore.setState({ entries: [], weights: [], notes: [], profile: null })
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

  it('marks the days that have food in the calendar', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 5, 15, 12) })
    useStore.setState({ entries: [entry('2026-06-03'), entry('2026-06-03'), entry('2026-06-10')] })
    renderDiary('2026-06-14')
    fireEvent.click(screen.getByRole('button', { name: /choose a date/ }))
    const cell = (d: number) => screen.getByRole('button', { name: new RegExp(`June ${d}, 2026`) })
    expect(screen.getAllByTestId('day-dot')).toHaveLength(2)
    expect(cell(3).querySelector('[data-testid="day-dot"]')).not.toBeNull()
    expect(cell(10).querySelector('[data-testid="day-dot"]')).not.toBeNull()
    expect(cell(14).querySelector('[data-testid="day-dot"]')).toBeNull()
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

  it('saves a weight still being typed before a swipe leaves its day', () => {
    const day = addDays(todayKey(), -2)
    renderDiary(day)
    const field = screen.getByRole('textbox', { name: 'Weight' })
    act(() => field.focus())
    fireEvent.change(field, { target: { value: '70.5' } })
    fireEvent.touchStart(dayBody(), { touches: [{ clientX: 250, clientY: 100 }] })
    fireEvent.touchEnd(dayBody(), { changedTouches: [{ clientX: 100, clientY: 100 }] })
    expect(useStore.getState().weights).toEqual([{ date: day, kg: 70.5 }])
  })

  it('never swipes past today', () => {
    const today = todayKey()
    const setDate = renderDiary(today)
    const body = dayBody()
    fireEvent.touchStart(body, { touches: [{ clientX: 250, clientY: 100 }] })
    fireEvent.touchMove(body, { touches: [{ clientX: 100, clientY: 100 }] })
    // The body stays locked in place: no slide toward a future day.
    expect(body.style.getPropertyValue('--drag')).toBe('0px')
    fireEvent.touchEnd(body, { changedTouches: [{ clientX: 100, clientY: 100 }] })
    expect(setDate).not.toHaveBeenCalled()
  })

  it('still trails the finger when swiping back from today', () => {
    renderDiary(todayKey())
    const body = dayBody()
    fireEvent.touchStart(body, { touches: [{ clientX: 100, clientY: 100 }] })
    fireEvent.touchMove(body, { touches: [{ clientX: 250, clientY: 100 }] })
    expect(body.style.getPropertyValue('--drag')).toBe('56px')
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

  it('shows protein per kg of body weight next to protein, marked once it meets 1.6', () => {
    const today = todayKey()
    useStore.setState({ weights: [{ date: today, kg: 50 }], entries: [entry(today, { id: 'a', protein: 70 })] })
    renderDiary(today)
    const perKg = document.querySelector('.macro .per-kg')
    expect(perKg?.textContent).toBe('×1.4')
    expect(perKg?.classList.contains('met')).toBe(false)
    act(() => {
      useStore.setState({ entries: [entry(today, { id: 'a', protein: 70 }), entry(today, { id: 'b', protein: 10 })] })
    })
    expect(document.querySelector('.macro .per-kg.met')?.textContent).toBe('×1.6')
  })

  it('shows no protein per kg without a weigh-in', () => {
    const today = todayKey()
    useStore.setState({ entries: [entry(today, { id: 'a' })] })
    renderDiary(today)
    expect(document.querySelector('.per-kg')).toBeNull()
  })

  it('shows the same food twice as one row with ×2, and +1 in its sheet logs one more', () => {
    const today = todayKey()
    useStore.setState({ entries: [entry(today, { id: 'a' }), entry(today, { id: 'b', createdAt: 9 })] })
    renderDiary(today)
    const row = screen.getByRole('button', { name: /^Salmon/ })
    expect(row.textContent).toContain('×2')
    expect(row.textContent).toContain('1,000')
    fireEvent.click(row)
    fireEvent.click(screen.getByRole('button', { name: 'Add one more to this meal' }))
    expect(useStore.getState().entries.filter((e) => e.meal === 'dinner')).toHaveLength(3)
    expect(screen.getByRole('button', { name: /^Salmon/ }).textContent).toContain('×3')
  })

  it('opens the add sheet from an empty meal row', () => {
    renderDiary(todayKey())
    fireEvent.click(screen.getByRole('button', { name: 'Add to lunch' }))
    expect(screen.getByRole('dialog')).toBeTruthy()
  })

  it('keeps the add sheet open after adding, ready for the next food', async () => {
    renderDiary(todayKey())
    fireEvent.click(screen.getByRole('button', { name: 'Add to lunch' }))
    fireEvent.click(await screen.findByRole('tab', { name: 'Manual' }))
    for (const name of ['Apple', 'Pear']) {
      fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), { target: { value: name } })
      fireEvent.change(screen.getByRole('textbox', { name: /Calories/ }), { target: { value: '50' } })
      fireEvent.blur(screen.getByRole('textbox', { name: /Calories/ }))
      fireEvent.click(screen.getByRole('button', { name: 'Save' }))
      expect(screen.getByRole('dialog')).toBeTruthy()
      // The bar lists everything added since the sheet opened.
      expect(screen.getByText(name === 'Apple' ? '✓ Added Apple' : '✓ Added Apple, Pear')).toBeTruthy()
    }
    expect(useStore.getState().entries.map((e) => e.name)).toEqual(['Apple', 'Pear'])
  })

  it('removes one food from the add sheet', async () => {
    useStore.setState({ entries: [entry(addDays(todayKey(), -1))] })
    renderDiary(todayKey())
    fireEvent.click(screen.getByRole('button', { name: 'Add to lunch' }))
    fireEvent.click(await screen.findByRole('button', { name: /^Salmon/ }))
    expect(useStore.getState().entries).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: 'Remove Salmon' }))
    expect(useStore.getState().entries).toHaveLength(1)
  })

  it('searches Open Food Facts by itself in its own group, whatever else matches', async () => {
    const href = (u: unknown) => (typeof u === 'string' ? u : u instanceof URL ? u.href : '')
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) =>
      href(url).includes('data.gov.il') && href(url).includes('q=humus')
        ? Response.json({
            result: { records: [{ Code: 1640, english_name: 'Salad, humus, homemade', food_energy: 269 }] },
          })
        : Response.json({ hits: [], result: { records: [] } }),
    )
    const offCalls = () =>
      spy.mock.calls.filter(([url]) => href(url).includes('openfoodfacts') && !href(url).includes('q=brands')).length
    renderDiary(todayKey())
    fireEvent.click(screen.getByRole('button', { name: 'Add to lunch' }))
    // The add sheet's code loads on first open.
    fireEvent.click(await screen.findByRole('tab', { name: 'Search' }))
    vi.useFakeTimers()
    const box = screen.getByRole('searchbox')
    fireEvent.change(box, { target: { value: 'banana' } })
    await act(() => vi.advanceTimersByTimeAsync(2000))
    expect(offCalls()).toBe(1)
    fireEvent.change(box, { target: { value: 'hummus' } })
    await act(() => vi.advanceTimersByTimeAsync(2000))
    expect(screen.getByRole('heading', { name: 'Ministry of Health' })).toBeTruthy()
    expect(screen.getByRole('button', { name: /^Salad, humus, homemade/ })).toBeTruthy()
    expect(offCalls()).toBe(2)
    fireEvent.change(box, { target: { value: 'zzqx' } })
    await act(() => vi.advanceTimersByTimeAsync(2000))
    expect(offCalls()).toBe(3)
    spy.mockRestore()
    vi.useRealTimers()
  })

  it('opens the amount step for a Tzameret result on its usual portion, and logs it only on Add', async () => {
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
    fireEvent.click(await screen.findByRole('tab', { name: 'Search' }))
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'humus' } })
    fireEvent.click(await screen.findByRole('button', { name: /^Salad, humus, homemade/ }, { timeout: 3000 }))
    expect((await screen.findByRole('radio', { name: 'tbsp · 38 g' })).getAttribute('aria-checked')).toBe('true')
    expect(useStore.getState().entries).toHaveLength(0)
    // Tzameret lists no fiber for it: "?", not a made-up 0.
    expect(screen.getByText('Fiber').parentElement?.textContent).toContain('?')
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
    toastQueue.visibleToasts[0]?.content.actions[0]?.run()
    expect(useStore.getState().entries).toEqual([original])
  })
  it('copies one food from its Food details sheet straight to today, same meal, and undoes it', () => {
    const today = todayKey()
    const yesterday = addDays(today, -1)
    useStore.setState({
      entries: [entry(yesterday, { name: 'Oats', meal: 'breakfast' }), entry(yesterday, { name: 'Salmon' })],
    })
    renderDiary(yesterday)
    // Meals have no copy button of their own any more.
    expect(screen.queryByRole('button', { name: /^Copy (breakfast|dinner)$/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Oats/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Copy to today' }))
    // No picker: it is copied at once.
    expect(screen.queryByRole('dialog')).toBeNull()
    const copied = useStore.getState().entries.filter((e) => e.date === today)
    expect(copied.map((e) => [e.name, e.meal])).toEqual([['Oats', 'breakfast']])
    expect(useStore.getState().entries).toHaveLength(3)
    // The toast says what went where: today's diary, not the clipboard.
    expect(toastQueue.visibleToasts[0]?.content.text).toBe("Copied Oats to today's breakfast")
    expect(toastQueue.visibleToasts[0]?.content.actions.map((a) => a.label)).toEqual(['Undo', 'View'])
    toastQueue.visibleToasts[0]?.content.actions[0]?.run()
    expect(useStore.getState().entries.filter((e) => e.date === today)).toHaveLength(0)
  })

  it('copies a whole day straight to today, each food in its own meal', () => {
    const today = todayKey()
    const day = addDays(today, -4)
    useStore.setState({
      entries: [entry(day, { name: 'Oats', meal: 'breakfast' }), entry(day, { name: 'Salmon' })],
    })
    const setDate = renderDiary(day)
    fireEvent.click(screen.getByRole('button', { name: 'Copy day to today' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(toastQueue.visibleToasts[0]?.content.text).toBe('Copied 2 foods to today')
    // View jumps to today, where the copies are.
    toastQueue.visibleToasts[0]?.content.actions[1]?.run()
    expect(setDate).toHaveBeenCalledWith(today)
    expect(
      useStore
        .getState()
        .entries.filter((e) => e.date === today)
        .map((e) => [e.name, e.meal]),
    ).toEqual([
      ['Oats', 'breakfast'],
      ['Salmon', 'dinner'],
    ])
  })

  it('offers no copy on today itself, where +1 logs a food again', () => {
    const today = todayKey()
    useStore.setState({ entries: [entry(today, { name: 'Oats' })] })
    renderDiary(today)
    expect(screen.queryByRole('button', { name: 'Copy day to today' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Oats/ }))
    expect(screen.queryByRole('button', { name: 'Copy to today' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Add one more to this meal' })).toBeTruthy()
  })

  it('hides Copy day on an empty day', () => {
    renderDiary(addDays(todayKey(), -1))
    expect(screen.queryByRole('button', { name: 'Copy day to today' })).toBeNull()
  })
})

describe('Diary summary', () => {
  const profile = { sex: 'male', birthYear: 1990, heightCm: 178, activity: 'moderate', rate: 0.5 } as const

  it('shows how big the deficit or surplus against TDEE is, only once food is logged', () => {
    useStore.setState({ profile: { ...profile, goal: 'lose' }, weights: [{ date: todayKey(), kg: 78 }] })
    renderDiary(todayKey())
    expect(screen.queryByText('Deficit')).toBeNull()
    for (const [kcal, word] of [
      [500, 'Deficit'],
      [9000, 'Surplus'],
    ] as const) {
      cleanup()
      useStore.setState({
        entries: [
          {
            id: 'e',
            date: todayKey(),
            meal: 'lunch',
            name: 'a',
            source: 'manual',
            createdAt: 1,
            kcal,
            protein: 0,
            carbs: 0,
            fat: 0,
          },
        ],
      })
      renderDiary(todayKey())
      expect(screen.getByText(word)).toBeTruthy()
    }
  })

  it('shows eaten next to TDEE, with no target and no over/remaining', () => {
    useStore.setState({ profile: { ...profile, goal: 'lose' }, weights: [{ date: todayKey(), kg: 78 }] })
    renderDiary(todayKey())
    expect(screen.queryByText('TDEE')).toBeTruthy()
    for (const word of ['Target', 'Remaining', 'Over']) expect(screen.queryByText(word)).toBeNull()
  })
})

describe('Thoughts for the day', () => {
  it('shows the day’s note and saves an edit once typing pauses', () => {
    vi.useFakeTimers()
    const today = todayKey()
    useStore.setState({ notes: [{ date: today, text: 'Hungry' }] })
    renderDiary(today)
    const box = screen.getByRole('textbox', { name: 'Thoughts for the day' })
    expect(box).toHaveProperty('value', 'Hungry')
    fireEvent.change(box, { target: { value: 'Hungry, but coped' } })
    expect(useStore.getState().notes).toEqual([{ date: today, text: 'Hungry' }])
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(useStore.getState().notes).toEqual([{ date: today, text: 'Hungry, but coped' }])
    vi.useRealTimers()
  })

  it('saves what was typed when the day changes before the pause', () => {
    const day = addDays(todayKey(), -1)
    renderDiary(day)
    fireEvent.change(screen.getByRole('textbox', { name: 'Thoughts for the day' }), {
      target: { value: 'No hunger at all' },
    })
    cleanup()
    expect(useStore.getState().notes).toEqual([{ date: day, text: 'No hunger at all' }])
  })
})
