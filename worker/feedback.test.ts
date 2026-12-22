import { describe, expect, it } from 'vite-plus/test'
import { issueBody, issueTitle, parseShot } from './feedback'

describe('feedback issues', () => {
  it('titles an issue with the first line, cut at a word when long', () => {
    expect(issueTitle('  Add a barcode scanner \nplease')).toBe('Add a barcode scanner')
    const long = issueTitle('the amount page should remember the last unit I picked for every single food in my list')
    expect(long.length).toBeLessThanOrEqual(70)
    expect(long).toBe('the amount page should remember the last unit I picked for every…')
  })

  it('keeps the whole message, the screenshot, and says who sent it from where', () => {
    const body = issueBody({
      message: 'line 1\nline 2 ',
      user: 'me',
      at: '2026-12-13T21:05:09.000Z',
      page: '/stats',
      browser: 'Edge`Android',
      shotUrl: 'https://kal.example/api/feedback-image/abc',
    })
    expect(body).toContain('line 1\nline 2\n\n![screenshot](https://kal.example/api/feedback-image/abc)')
    expect(body).toContain('**me**, 2026-12-13 21:05 UTC · page `/stats` · `EdgeAndroid`')
  })

  it('never puts a whole email in the issue', () => {
    const body = issueBody({ message: 'hi', user: 'dana.levi@mail.com', at: '2026-12-13T21:05:09.000Z' })
    expect(body).toContain('**da…@…**')
    expect(body).not.toContain('mail.com')
  })

  it('takes only JPEG or PNG data URLs as screenshots', () => {
    expect(parseShot('data:image/jpeg;base64,AAAA')).toEqual({ type: 'image/jpeg', data: 'AAAA' })
    expect(parseShot('data:image/svg+xml;base64,AAAA')).toBeNull()
    expect(parseShot('https://x/y.png')).toBeNull()
  })
})
