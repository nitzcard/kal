import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { useStore } from '../store'
import AddFood from './AddFood'

beforeEach(() => {
  localStorage.clear()
  useStore.setState({ entries: [], weights: [], foods: [], profile: null })
  useStore.getState().setSettings({ lang: 'en', provider: 'free' })
  const item = { name: 'Granola', amount: '40 g', grams: 40, kcal: 180, protein_g: 4, carbs_g: 26, fat_g: 7 }
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) =>
    (typeof url === 'string' ? url : '').includes('pollinations')
      ? Response.json({ choices: [{ message: { content: JSON.stringify({ items: [item] }) } }] })
      : new Response(null, { status: 204 }),
  )
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('My foods', () => {
  it('saves an AI result without logging it, then adds it from Search by weight', async () => {
    render(<AddFood date="2026-12-05" initialMeal="lunch" onDone={() => {}} />)
    fireEvent.click(screen.getByRole('tab', { name: 'Describe' }))
    fireEvent.change(screen.getByRole('textbox', { name: /what did you eat/i }), { target: { value: 'granola' } })
    fireEvent.click(screen.getByRole('button', { name: 'Estimate' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Save to My foods' }))
    expect(screen.getByRole('button', { name: 'Remove from My foods' })).toBeTruthy()
    expect(useStore.getState().foods).toMatchObject([{ name: 'Granola', grams: 40, kcal: 180 }])
    expect(useStore.getState().entries).toEqual([])

    fireEvent.click(screen.getByRole('tab', { name: 'Search' }))
    fireEvent.click(screen.getByRole('button', { name: /^Granola/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(useStore.getState().entries).toMatchObject([{ name: 'Granola', amount: '40 g', kcal: 180, source: 'ai' }])
  })
})

describe('Tabs', () => {
  it('keeps what was typed when switching tabs and back', () => {
    render(<AddFood date="2026-12-05" initialMeal="lunch" onDone={() => {}} />)
    fireEvent.click(screen.getByRole('tab', { name: 'Describe' }))
    fireEvent.change(screen.getByRole('textbox', { name: /what did you eat/i }), { target: { value: 'two eggs' } })
    fireEvent.click(screen.getByRole('tab', { name: 'Manual' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), { target: { value: 'Toast' } })
    fireEvent.click(screen.getByRole('tab', { name: 'Describe' }))
    expect(screen.getByDisplayValue('two eggs')).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: 'Manual' }))
    expect(screen.getByDisplayValue('Toast')).toBeTruthy()
  })
})

describe('Built-in units', () => {
  it('starts a food eaten by count on one unit', () => {
    render(<AddFood date="2026-12-05" initialMeal="lunch" onDone={() => {}} />)
    fireEvent.click(screen.getByRole('tab', { name: 'Search' }))
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'egg whole' } })
    fireEvent.click(screen.getByRole('button', { name: /^Egg, whole \(large\)/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(useStore.getState().entries).toMatchObject([{ amount: '1 egg (55 g)', kcal: 79 }])
  })
})

describe('Default amount', () => {
  const pickCottage = () => {
    render(<AddFood date="2026-12-05" initialMeal="lunch" onDone={() => {}} />)
    fireEvent.click(screen.getByRole('tab', { name: 'Search' }))
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'cottage' } })
    // The history row comes first; the built-in food is the last match.
    fireEvent.click(screen.getAllByRole('button', { name: /^Cottage cheese 5%/ }).at(-1)!)
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
  }

  it('starts a packaged food on its package weight', () => {
    pickCottage()
    expect(useStore.getState().entries).toMatchObject([{ amount: '250 g' }])
  })

  it('starts on the weight eaten last time', () => {
    const old = { id: 'a', date: '2026-12-04', meal: 'lunch', name: 'Cottage cheese 5%', source: 'db' } as const
    useStore.setState({
      entries: [{ ...old, amount: '1 tub (180 g)', kcal: 1, protein: 0, carbs: 0, fat: 0, createdAt: 1 }],
    })
    pickCottage()
    expect(useStore.getState().entries.at(-1)).toMatchObject({ amount: '180 g' })
  })
})

describe('Usual foods', () => {
  it('adds a food from history with its portion in one tap', () => {
    const old = { id: 'a', date: '2026-12-04', meal: 'lunch', name: 'Rice', source: 'db' } as const
    useStore.setState({
      entries: [{ ...old, amount: '180 g', kcal: 234, protein: 5, carbs: 50, fat: 1, createdAt: 1 }],
    })
    render(<AddFood date="2026-12-05" initialMeal="dinner" onDone={() => {}} />)
    fireEvent.click(screen.getByRole('tab', { name: 'Describe' }))
    const tags = within(screen.getByRole('group', { name: 'Your usual foods' }))
    fireEvent.click(tags.getByRole('button', { name: /^Rice/ }))
    expect(useStore.getState().entries.at(-1)).toMatchObject({ date: '2026-12-05', meal: 'dinner', amount: '180 g' })
  })
})

describe('History in Search', () => {
  it('filters the history, lists it first and logs the same portion', () => {
    const old = { date: '2026-12-04', meal: 'lunch', source: 'db', protein: 0, carbs: 0, fat: 0 } as const
    useStore.setState({
      entries: [
        { ...old, id: 'a', name: 'Cottage cheese 5%', amount: '180 g', kcal: 176, createdAt: 1 },
        { ...old, id: 'b', name: 'Salmon', kcal: 500, createdAt: 2 },
      ],
    })
    render(<AddFood date="2026-12-05" initialMeal="lunch" onDone={() => {}} />)
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'cottage' } })
    expect(screen.queryByRole('button', { name: /^Salmon/ })).toBeNull()
    fireEvent.click(screen.getAllByRole('button', { name: /^Cottage cheese 5%/ })[0]!)
    expect(useStore.getState().entries.at(-1)).toMatchObject({ date: '2026-12-05', amount: '180 g', kcal: 176 })
  })
})
