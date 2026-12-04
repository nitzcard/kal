import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import App from './App'
import { ErrorBoundary } from './components/ErrorBoundary'
import { STORAGE_KEY, useStore } from './store'

beforeEach(() => {
  vi.stubGlobal('scrollTo', () => {}) // not implemented in jsdom
  localStorage.clear()
  location.hash = ''
  useStore.setState({ entries: [], weights: [], profile: null })
  useStore.getState().setSettings({ lang: 'en' })
})
afterEach(cleanup)

describe('App smoke test', () => {
  it('renders the diary and switches to settings', () => {
    render(<App />)
    expect(screen.getAllByText('Breakfast').length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: /settings/i }))
    expect(location.hash).toBe('#/settings')
  })

  it('survives corrupted storage', async () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        state: { entries: [{ bogus: true }], weights: 'x', profile: 7 },
        version: 1,
      }),
    )
    await act(() => useStore.persist.rehydrate())
    expect(useStore.getState().entries).toEqual([])
    render(<App />)
    expect(screen.getAllByText('Breakfast').length).toBeGreaterThan(0)
  })

  it('shows a recovery screen instead of a blank page on a render error', () => {
    const Boom = () => {
      throw new Error('kaboom')
    }
    const original = console.error
    console.error = () => {}
    try {
      render(
        <ErrorBoundary>
          <Boom />
        </ErrorBoundary>,
      )
    } finally {
      console.error = original
    }
    expect(screen.getByRole('alert').textContent).toContain('kaboom')
  })
})
