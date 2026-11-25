import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useStore } from '../store'
import { addDays, todayKey } from '../lib/date'
import Diary from './Diary'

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
    expect((screen.getByRole('button', { name: 'Next day' }) as HTMLButtonElement).disabled).toBe(true)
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
    const body = document.querySelector('.day-body') as HTMLElement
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
    const body = document.querySelector('.day-body') as HTMLElement
    fireEvent.touchStart(body, { touches: [{ clientX: 250, clientY: 100 }] })
    fireEvent.touchEnd(body, { changedTouches: [{ clientX: 100, clientY: 100 }] })
    expect(setDate).not.toHaveBeenCalled()
  })
})
