import { describe, expect, it } from 'vite-plus/test'
import { participants, studiesPooled } from './researchCounts.ts'

/** Sentences from real abstracts on the Research page that were once read wrong. */
describe('people and studies read from an abstract', () => {
  it('reads "2 million participants" as 2 million, not 2 (PMID 41533766)', () => {
    const text =
      'CONCLUSIONS: Sixteen cohort studies including over 2 million participants met inclusion criteria. High UPF ' +
      'intake was modestly associated with increased CRC risk (RR 1.13, 95% CI, 1.06-1.20).'
    expect(studiesPooled(text)).toBe(16)
    expect(participants(text, true, 16)).toBe(2_000_000)
    expect(participants('A cohort of 1.5 million adults.')).toBe(1_500_000)
  })

  it('reads counts next to punctuation and thousands split by a space', () => {
    expect(participants('RESULTS: Thirty-one RCTs, involving 1009 participants, were included.', true)).toBe(1009)
    expect(participants('Sixteen randomized trials including 97 199 participants were analysed.', true)).toBe(97199)
    expect(participants('20 observational studies (14\u202f554 participants) were included.', true)).toBe(14554)
  })

  it("doesn't take a review's subgroup study counts or ranges for its head count", () => {
    const drugs =
      'Twenty-three studies investigating the effects of aspirin (n=4), ibuprofen (n=6), paracetamol (n=16) and ' +
      'tramadol (n=4) on exercise performance were included.'
    expect(participants(drugs, true)).toBeUndefined()
    expect(participants('Nineteen RCTs (n = 961) were included, with goal setting (n = 15).', true)).toBe(961)
    expect(participants('Fifteen reports comprising 16 trial comparisons (N = 1,353) were included.', true)).toBe(1353)
    const range = 'Nine studies met the inclusion criteria, with sample sizes ranging from 143 to 41,220 participants.'
    expect(participants(range, true)).toBeUndefined()
    expect(
      participants('The trials included 412 athletes, with sample sizes ranging from 20 to 78 participants.'),
    ).toBe(412)
    expect(
      participants('Six studies involving participants with a mean age of 27-34 years met the criteria.', true),
    ).toBe(undefined)
    // A trial still counts its arms: the largest is the whole trial.
    expect(participants('In 24 older adults (n = 30), 12 weeks of training.')).toBe(30)
  })

  it('has no head count in a review with no more people than studies', () => {
    expect(participants('A total of 26 studies with 26 participants were included.', true, 26)).toBeUndefined()
  })

  it('skips search counts and takes what was included', () => {
    expect(studiesPooled('RESULTS: From 4749 studies screened, 36 met the inclusion criteria.')).toBe(36)
    expect(studiesPooled('Of 1018 studies identified, 10 met the eligibility criteria.')).toBe(10)
    expect(
      studiesPooled('Initially, 89,188 articles were identified, but only 15 met the criteria, and 14 were included.'),
    ).toBe(14)
    expect(
      studiesPooled(
        'A total of 297 records were identified, of which 52 full-text articles were assessed for eligibility. ' +
          'Six studies were included in the final qualitative synthesis.',
      ),
    ).toBe(6)
    expect(
      studiesPooled('A total of 8,634 studies were initially identified, and 21 studies (n=569) were included.'),
    ).toBe(21)
    expect(studiesPooled('RESULTS: Twenty-eight studies were identified and included in the review.')).toBe(28)
    expect(studiesPooled('Of 3781 citations, n = 9 studies were included involving 422 participants.')).toBe(9)
  })

  it('takes the count of the sentence that says what was included', () => {
    expect(
      studiesPooled(
        'RESULTS: Twenty-five randomised controlled trials involving 1464 participants were included; 21 trials enrolled adults.',
      ),
    ).toBe(25)
    expect(
      studiesPooled(
        'For this review update, we included six new trials. We included 26 trials (involving 186,305 women), though ' +
          'only 24 trials contributed data.',
      ),
    ).toBe(26)
    expect(
      studiesPooled('RESULTS: Fourteen studies, including 12 randomized controlled trials and 2 cohort studies.'),
    ).toBe(14)
    expect(studiesPooled('Twenty-five articles from 24 studies (n = 2067) were included.')).toBe(24)
    expect(studiesPooled('RESULTS Ten RCTs and 19 cohort studies involving 33 696 patients were included.')).toBe(29)
    expect(studiesPooled('We included 23 randomized controlled trials and 4 cohort studies.')).toBe(27)
  })

  it('reads spelled-out study counts and ignores years', () => {
    expect(
      studiesPooled('searched through June 2026 for interventional studies. Twenty-six studies were included'),
    ).toBe(26)
  })
})
