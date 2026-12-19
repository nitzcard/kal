import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test'
import type { ResearchPaper } from '../schema'
import { useStore } from '../store'
import { fakeServer } from '../test/fakeServer'
import Research from './Research'

const paper = (pmid: string, over: Partial<ResearchPaper> = {}): ResearchPaper => ({
  pmid,
  added: '2026-12-05',
  date: '2026-11-28',
  title: `Study ${pmid}`,
  journal: 'Sports Med',
  design: 'rct',
  topics: ['training'],
  n: 120,
  conclusion: `Conclusion ${pmid}.`,
  ...over,
})

/** Opens a dropdown by its label and picks an option. */
async function pick(label: RegExp, option: string) {
  fireEvent.click(screen.getByRole('button', { name: label }))
  fireEvent.click(await screen.findByRole('option', { name: option }))
}

beforeEach(() => useStore.getState().setSettings({ lang: 'en' }))
afterEach(cleanup)

describe('Research', () => {
  it('lists studies, with the summary in the app language or the abstract conclusion', async () => {
    fakeServer().research = [
      paper('1', {
        design: 'meta',
        studies: 49,
        n: 1863,
        summary: { en: 'Protein helped a bit.', he: 'חלבון עזר מעט.' },
      }),
      paper('2'),
    ]
    render(<Research />)
    expect(await screen.findByText('Protein helped a bit.')).toBeTruthy()
    // Once in the type dropdown's hidden select, once on the card.
    expect(screen.getAllByText('Meta-analysis')).toHaveLength(2)
    expect(screen.getByText('49 studies · 1,863 people · Sports Med')).toBeTruthy()
    expect(screen.getByText('Conclusion 2.')).toBeTruthy()
    expect(screen.getAllByRole('link', { name: /Open on PubMed/ })[1]?.getAttribute('href')).toBe(
      'https://pubmed.ncbi.nlm.nih.gov/2/',
    )
  })

  it('shows the card: simple title, description, conclusion and quality with its reason', async () => {
    fakeServer().research = [
      paper('1', {
        card: {
          quality: 'high',
          en: { title: 'Protein helps', summary: 'Adults ate more.', conclusion: 'More muscle.', why: 'Big review.' },
          he: { title: 'חלבון עוזר', summary: 'מבוגרים אכלו יותר.', conclusion: 'יותר שריר.', why: 'סקירה גדולה.' },
        },
      }),
    ]
    render(<Research />)
    expect(await screen.findByRole('heading', { name: 'Protein helps' })).toBeTruthy()
    expect(screen.getByText('Adults ate more.')).toBeTruthy()
    expect(screen.getByText('Quality: high')).toBeTruthy()
    expect(screen.getByText('Big review.')).toBeTruthy()
  })

  it('shows a progress bar while the job runs', async () => {
    fakeServer().researchRunning = { stage: 'write', percent: 40 }
    render(<Research />)
    expect(await screen.findByText('Writing the summaries…')).toBeTruthy()
    expect(screen.getByRole('meter', { name: 'Fetching studies' }).getAttribute('aria-valuenow')).toBe('40')
  })

  it('searches by words and filters by study type', async () => {
    fakeServer().research = [
      paper('1', { title: 'Creatine and sprints', design: 'rct' }),
      paper('2', { title: 'Protein timing', design: 'meta' }),
    ]
    render(<Research />)
    await screen.findByText('Creatine and sprints')
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search studies' }), { target: { value: 'protein' } })
    expect(screen.queryByText('Creatine and sprints')).toBeNull()
    expect(screen.getByText('Protein timing')).toBeTruthy()
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search studies' }), { target: { value: '' } })
    await pick(/Type/, 'Randomized trial')
    expect(screen.queryByText('Protein timing')).toBeNull()
    expect(screen.getByText('Creatine and sprints')).toBeTruthy()
  })

  it('filters by topic', async () => {
    fakeServer().research = [paper('1', { topics: ['nutrition'] }), paper('2', { topics: ['physio', 'training'] })]
    render(<Research />)
    await screen.findByText('Study 1')
    fireEvent.click(screen.getByRole('radio', { name: 'Physio' }))
    expect(screen.queryByText('Study 1')).toBeNull()
    expect(screen.getByText('Study 2')).toBeTruthy()
    fireEvent.click(screen.getByRole('radio', { name: 'Nutrition' }))
    expect(screen.getByText('Study 1')).toBeTruthy()
    expect(screen.queryByText('Study 2')).toBeNull()
  })

  it('offers to try again when loading fails', async () => {
    const server = fakeServer()
    let fail = true
    server.intercept((_, path) => (path === '/api/research' && fail ? new Response(null, { status: 500 }) : undefined))
    server.research = [paper('1')]
    render(<Research />)
    fail = false
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Study 1')).toBeTruthy()
  })

  it('shows when studies were last fetched, and starts a fetch from the (i)', async () => {
    const server = fakeServer()
    server.researchFetchedAt = '2026-12-05T03:20:00.000Z'
    render(<Research />)
    expect(await screen.findByText(/Last fetch:/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'How studies are chosen' }))
    expect(screen.getByText(/PubMed \(NCBI E-utilities\)/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Fetch now' }))
    expect(await screen.findByText(/Started\./)).toBeTruthy()
    expect(server.calls).toContain('POST /api/research/refresh')
  })

  it('says so when it has never been fetched', async () => {
    render(<Research />)
    expect(await screen.findByText('Not fetched yet')).toBeTruthy()
  })

  it('links to the how-to-read-a-study guide, which opens at /research/guide', async () => {
    fakeServer().research = [paper('1')]
    render(<Research />)
    expect((await screen.findByRole('link', { name: 'How to read a study' })).getAttribute('href')).toBe(
      '/research/guide',
    )
    cleanup()
    render(<Research pmid="guide" />)
    expect(screen.getByRole('heading', { name: 'How to read a study' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Strongest to weakest evidence' })).toBeTruthy()
    expect(screen.getByText('Meta-analysis')).toBeTruthy()
    expect(screen.getByText('Who paid')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'All studies' }).getAttribute('href')).toBe('/research')
  })

  it('lists the newest publication first and filters by time', async () => {
    const day = (n: number) => {
      const d = new Date()
      d.setDate(d.getDate() - n)
      return d.toISOString().slice(0, 10)
    }
    // Fetched in another order: the newest fetch found an older study.
    fakeServer().research = [
      paper('1', { date: day(200), added: day(0) }),
      paper('2', { date: day(2), added: day(1) }),
      paper('3', { date: day(20), added: day(3) }),
    ]
    render(<Research />)
    await screen.findByText('Study 2')
    const titles = () => screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
    expect(titles()).toEqual(['Study 2', 'Study 3', 'Study 1'])
    expect(screen.getAllByText(/Awaiting summary/)).toHaveLength(3)
    await pick(/Published/, 'Week')
    expect(titles()).toEqual(['Study 2'])
    await pick(/Published/, 'Month')
    expect(titles()).toEqual(['Study 2', 'Study 3'])
  })
})
