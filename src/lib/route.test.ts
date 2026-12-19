import { afterEach, describe, expect, it } from 'vite-plus/test'
import { navigate, parseRoute, pathFromOldHash, tabPath, upgradeOldHash } from './route'

afterEach(() => history.replaceState(null, '', '/'))

describe('route', () => {
  it('reads pages, one study and the docs viewer from the path', () => {
    expect(parseRoute('/')).toEqual({ tab: 'diary', study: null, docs: null })
    expect(parseRoute('/settings')).toEqual({ tab: 'settings', study: null, docs: null })
    expect(parseRoute('/ask/')).toEqual({ tab: 'ask', study: null, docs: null })
    expect(parseRoute('/research/123')).toEqual({ tab: 'research', study: '123', docs: null })
    expect(parseRoute('/research/guide')).toEqual({ tab: 'research', study: 'guide', docs: null })
    expect(parseRoute('/docs')).toEqual({ tab: 'diary', study: null, docs: '' })
    expect(parseRoute('/docs/SOURCES')).toEqual({ tab: 'diary', study: null, docs: 'SOURCES' })
    expect(parseRoute('/docs/%E0%A4%A')).toMatchObject({ docs: '%E0%A4%A' })
    expect(parseRoute('/weight')).toEqual({ tab: 'stats', study: null, docs: null })
    expect(parseRoute('/nope')).toEqual({ tab: 'diary', study: null, docs: null })
  })

  it('puts the diary at the home page', () => {
    expect(tabPath('diary')).toBe('/')
    expect(tabPath('stats')).toBe('/stats')
  })

  it('turns old #/ links into paths', () => {
    expect(pathFromOldHash('#/settings')).toBe('/settings')
    expect(pathFromOldHash('#/diary')).toBe('/')
    expect(pathFromOldHash('#/')).toBe('/')
    expect(pathFromOldHash('#/research/42')).toBe('/research/42')
    expect(pathFromOldHash('#/docs')).toBe('/docs')
    expect(pathFromOldHash('#/docs/SOURCES.md')).toBe('/docs/SOURCES')
    expect(pathFromOldHash('#/docs/docs/SET_POINT.md')).toBe('/docs/SET_POINT')
    expect(pathFromOldHash('#top')).toBeNull()
    expect(pathFromOldHash('')).toBeNull()
  })

  it('replaces an old hash address in place, and moves without reloading', () => {
    history.replaceState(null, '', '/#/stats')
    const before = history.length
    expect(upgradeOldHash()).toBe(true)
    expect(location.pathname + location.hash).toBe('/stats')
    expect(history.length).toBe(before)
    expect(upgradeOldHash()).toBe(false)

    // The Weight page moved into Progress.
    history.replaceState(null, '', '/weight')
    expect(upgradeOldHash()).toBe(true)
    expect(location.pathname).toBe('/stats')
    history.replaceState(null, '', '/#/weight')
    expect(upgradeOldHash()).toBe(true)
    expect(parseRoute(location.pathname).tab).toBe('stats')

    let moved = 0
    const onMove = () => moved++
    window.addEventListener('popstate', onMove)
    navigate('/settings')
    navigate('/settings')
    window.removeEventListener('popstate', onMove)
    expect(location.pathname).toBe('/settings')
    expect(moved).toBe(1)
  })
})
