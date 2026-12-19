import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test'
import { useStore } from '../../store'
import { toastQueue } from '../../lib/toast'
import { DayWeight } from './DayWeight'

const DAY = '2026-06-02'

beforeEach(() => {
  localStorage.clear()
  useStore.setState({ entries: [], weights: [], profile: null })
  useStore.getState().setSettings({ lang: 'en' })
})
afterEach(() => {
  cleanup()
  toastQueue.clear()
})

const field = () => screen.getByRole('textbox', { name: 'Weight' })
const type = (v: string) => {
  fireEvent.focus(field())
  fireEvent.change(field(), { target: { value: v } })
  fireEvent.blur(field())
}

describe('DayWeight', () => {
  it('saves the weigh-in, two decimals kept, when the field is left', () => {
    render(<DayWeight date={DAY} />)
    type('60.75')
    expect(useStore.getState().weights).toEqual([{ date: DAY, kg: 60.75 }])
  })

  it('flags an out-of-range weight and saves nothing', () => {
    render(<DayWeight date={DAY} />)
    type('5')
    expect(field().getAttribute('aria-invalid')).toBe('true')
    expect(useStore.getState().weights).toEqual([])
  })

  it("shows the day's weigh-in, and emptying it deletes it with Undo", () => {
    useStore.getState().setWeight(DAY, 70.5)
    render(<DayWeight date={DAY} />)
    expect(field()).toHaveProperty('value', '70.5')
    type('')
    expect(useStore.getState().weights).toEqual([])
    const [shown] = toastQueue.visibleToasts
    expect(shown?.content.text).toBe('Weigh-in deleted')
    shown?.content.actions[0]?.run()
    expect(useStore.getState().weights).toEqual([{ date: DAY, kg: 70.5 }])
  })
})
