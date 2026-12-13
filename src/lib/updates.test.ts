import { beforeEach, describe, expect, it } from 'vite-plus/test'
import { entryOf, justUpdated } from './updates'

describe('updates', () => {
  beforeEach(() => sessionStorage.clear())

  it('reads the entry file out of the page', () => {
    const html =
      '<script type="module" crossorigin src="/assets/index-B2tHBZpt.js"></script><link href="/assets/x-1.css">'
    expect(entryOf(html)).toBe('/assets/index-B2tHBZpt.js')
    expect(entryOf('<html></html>')).toBeNull()
  })

  it('tells once that the app just updated', () => {
    expect(justUpdated()).toBe(false)
    sessionStorage.setItem('kal-updated', '1')
    expect(justUpdated()).toBe(true)
    expect(justUpdated()).toBe(false)
  })
})
