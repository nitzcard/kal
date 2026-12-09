import { describe, expect, it } from 'vite-plus/test'
import { researchPaperSchema } from '../src/schema'
import { pickLang, withPreview } from './share'

const paper = researchPaperSchema.parse({
  pmid: '7',
  added: '2026-12-01',
  date: '2026-11-30',
  title: 'Original <title>',
  journal: 'J',
  design: 'rct',
  topics: ['training'],
  conclusion: 'Lifting "helped".',
  card: {
    quality: 'high',
    en: { title: 'Lifting helps', summary: 's', conclusion: 'It helped.', why: 'w' },
    he: { title: 'הרמת משקולות עוזרת', summary: 's', conclusion: 'זה עזר.', why: 'w' },
  },
})

describe('share preview', () => {
  const html = '<head><title>Kal</title></head>'
  it('puts the study in the page head, in the visitor language', () => {
    const he = withPreview(html, paper, 'he', 'https://kal.test/research/7')
    expect(he).toContain('<meta property="og:title" content="הרמת משקולות עוזרת" />')
    expect(he).toContain('<meta property="og:url" content="https://kal.test/research/7" />')
    expect(withPreview(html, paper, 'en', 'https://kal.test/research/7')).toContain('content="It helped."')
  })
  it('escapes the study text', () => {
    const plain = researchPaperSchema.parse({ ...paper, card: undefined })
    const out = withPreview(html, plain, 'en', 'https://kal.test/research/7')
    expect(out).toContain('Original &lt;title&gt;')
    expect(out).toContain('Lifting &quot;helped&quot;.')
  })
  it('picks Hebrew unless English comes first', () => {
    expect(pickLang(null)).toBe('he')
    expect(pickLang('en-US,en;q=0.9')).toBe('en')
    expect(pickLang('he-IL')).toBe('he')
  })
})
