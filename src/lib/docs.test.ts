import { describe, expect, it } from 'vite-plus/test'
import { docFile, docPaths, renderDoc } from './docs'
import { docName } from './route'

describe('docs', () => {
  it('lists the project Markdown files, not tool settings', () => {
    expect(docPaths).toContain('README.md')
    expect(docPaths.some((p) => p.startsWith('.claude/') || p.startsWith('node_modules/'))).toBe(false)
  })

  it('collects the docs in docs/, README and CLAUDE stay at the root', () => {
    expect(docPaths).toEqual(expect.arrayContaining(['CLAUDE.md', 'docs/SOURCES.md', 'docs/SET_POINT.md']))
    expect(docPaths.filter((p) => !p.includes('/'))).toEqual(['CLAUDE.md', 'README.md'])
  })

  it('gives every file its own short address', () => {
    expect(new Set(docPaths.map(docName)).size).toBe(docPaths.length)
    expect(docFile('SOURCES')).toBe('docs/SOURCES.md')
    expect(docFile('README')).toBe('README.md')
    expect(docFile('nope')).toBeUndefined()
  })

  it('keeps links to other files inside the viewer and opens outside links in a new tab', () => {
    expect(renderDoc('[s](docs/SOURCES.md#x)', 'README.md')).toContain('href="/docs/SOURCES"')
    expect(renderDoc('[r](../README.md)', 'docs/SOURCES.md')).toContain('href="/docs/README"')
    expect(renderDoc('[w](https://example.com)', 'README.md')).toContain('target="_blank"')
    expect(renderDoc('[gone](nope.md)', 'README.md')).not.toContain('<a')
  })
})
