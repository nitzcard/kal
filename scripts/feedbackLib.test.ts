import { describe, expect, it } from 'vite-plus/test'
import { issueBody, issueTitle } from './feedbackLib.ts'

describe('feedback issues', () => {
  it('titles an issue with the first line, cut at a word when long', () => {
    expect(issueTitle('  Add a barcode scanner \nplease')).toBe('Add a barcode scanner')
    const long = issueTitle('the amount page should remember the last unit I picked for every single food in my list')
    expect(long.length).toBeLessThanOrEqual(70)
    expect(long).toBe('the amount page should remember the last unit I picked for every…')
  })

  it('keeps the whole message and says who sent it', () => {
    const body = issueBody({ id: 7, user_id: 'me', message: 'line 1\nline 2 ', created_at: '2026-12-13T21:05:09.000Z' })
    expect(body).toContain('line 1\nline 2\n')
    expect(body).toContain('**me**, 2026-12-13 21:05 UTC (feedback #7)')
  })
})
