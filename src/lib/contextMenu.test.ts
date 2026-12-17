import { describe, expect, it } from 'vite-plus/test'
import { blockAppMenus, keepsMenu } from './contextMenu'

describe('app menus', () => {
  it('keeps the menu on fields, reading text and outside links only', () => {
    document.body.innerHTML = `
      <button id="b"><span id="in">Add</span></button>
      <a id="nav" href="/stats">Stats</a>
      <input id="f" />
      <div class="selectable"><p id="text">Study</p><button id="copy">Copy</button>
        <a id="out" href="https://pubmed.ncbi.nlm.nih.gov/1/" target="_blank">PubMed</a></div>`
    const id = (x: string) => document.getElementById(x)
    expect(keepsMenu(id('in'))).toBe(false)
    expect(keepsMenu(id('nav'))).toBe(false)
    expect(keepsMenu(id('f'))).toBe(true)
    expect(keepsMenu(id('text'))).toBe(true)
    expect(keepsMenu(id('copy'))).toBe(false)
    expect(keepsMenu(id('out'))).toBe(true)
  })

  it('cancels the browser menu on a control', () => {
    document.body.innerHTML = '<button id="b">Add</button><input id="f" />'
    blockAppMenus()
    const menu = (x: string) => {
      const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
      document.getElementById(x)?.dispatchEvent(e)
      return e.defaultPrevented
    }
    expect(menu('b')).toBe(true)
    expect(menu('f')).toBe(false)
  })
})
