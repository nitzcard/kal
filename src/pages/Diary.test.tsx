import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { useStore } from '../store'
import { useToastStore } from '../lib/toast'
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
    fireEvent.click(screen.getByRole('button', { name: 'Today' }))
    expect(setDate).toHaveBeenCalledWith(today)
  })

  it('hides the Today button when already on today', () => {
    renderDiary(todayKey())
    expect(screen.queryByRole('button', { name: 'Today' })).toBeNull()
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

  it('clamps a future date from the picker to today', () => {
    const today = todayKey()
    const setDate = renderDiary(addDays(today, -1))
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: addDays(today, 5) } })
    expect(setDate).toHaveBeenCalledWith(today)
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
  beforeEach(() => useToastStore.setState({ current: null }))

  it('offers copying a meal from yesterday only when yesterday had it, and undoes the copy', () => {
    const today = todayKey()
    useStore.setState({ entries: [entry(addDays(today, -1))] })
    renderDiary(today)
    // Only dinner was logged yesterday.
    const copy = screen.getAllByRole('button', { name: /Same as yesterday/ })
    expect(copy).toHaveLength(1)
    fireEvent.click(copy[0]!)
    expect(useStore.getState().entries.filter((e) => e.date === today)).toHaveLength(1)
    useToastStore.getState().current?.action?.run()
    expect(useStore.getState().entries.filter((e) => e.date === today)).toHaveLength(0)
  })

  it('opens the add sheet from an empty meal row', () => {
    renderDiary(todayKey())
    fireEvent.click(screen.getByRole('button', { name: 'Add to lunch' }))
    expect(screen.getByRole('dialog')).toBeTruthy()
  })

  it('restores a deleted entry from the Undo toast', () => {
    const today = todayKey()
    const original = entry(today)
    useStore.setState({ entries: [original] })
    renderDiary(today)
    fireEvent.click(screen.getByRole('button', { name: /Salmon/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(useStore.getState().entries).toHaveLength(0)
    expect(useToastStore.getState().current?.text).toBe('Deleted Salmon')
    useToastStore.getState().current?.action?.run()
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
