import { renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vite-plus/test'
import { historySettled, layerDepth, useBackClose } from './backClose'
import { navigate } from './route'

const popped = () => new Promise((resolve) => window.addEventListener('popstate', resolve, { once: true }))

describe('Back closes what is open', () => {
  it('adds an entry while open and closes on Back', async () => {
    history.replaceState(null, '', '/')
    const close = vi.fn<() => void>()
    renderHook(({ open }) => useBackClose(open, close), { initialProps: { open: true } })
    await historySettled()
    expect(layerDepth()).toBe(1)
    const back = popped()
    history.back()
    await back
    expect(close).toHaveBeenCalledOnce()
    expect(layerDepth()).toBe(0)
  })

  it('takes its entry off when closed another way, inner layer first', async () => {
    history.replaceState(null, '', '/')
    const outer = renderHook(({ open }) => useBackClose(open, () => {}), { initialProps: { open: true } })
    const inner = renderHook(({ open }) => useBackClose(open, () => {}), { initialProps: { open: true } })
    await historySettled()
    expect(layerDepth()).toBe(2)
    inner.rerender({ open: false })
    await historySettled()
    expect(layerDepth()).toBe(1)
    outer.rerender({ open: false })
    await historySettled()
    expect(layerDepth()).toBe(0)
    expect(location.pathname).toBe('/')
  })

  it('a page opened from a sheet replaces the sheet entry, and the sheet closes', async () => {
    history.replaceState(null, '', '/')
    const close = vi.fn<() => void>()
    renderHook(() => useBackClose(true, close))
    await historySettled()
    navigate('/settings')
    await historySettled()
    expect(close).toHaveBeenCalledOnce()
    expect(location.pathname).toBe('/settings')
    expect(layerDepth()).toBe(0)
    // Back from the new page returns to the page under the sheet, not to an empty sheet entry.
    const back = popped()
    history.back()
    await back
    expect(location.pathname).toBe('/')
    expect(layerDepth()).toBe(0)
  })
})
