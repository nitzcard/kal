import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { useStore } from '../store'
import AddFood from './AddFood'
import { gramsIn } from '../lib/history'

beforeEach(() => {
  localStorage.clear()
  useStore.setState({ entries: [], weights: [], foods: [], profile: null })
  useStore.getState().setSettings({ lang: 'en', provider: 'free' })
  const item = { name: 'Granola', amount: '40 g', grams: 40, kcal: 180, protein_g: 4, carbs_g: 26, fat_g: 7 }
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) =>
    (typeof url === 'string' ? url : '').includes('/api/ai')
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
    render(<AddFood date="2026-12-05" initialMeal="lunch" />)
    fireEvent.click(screen.getByRole('tab', { name: 'Describe' }))
    fireEvent.change(screen.getByRole('textbox', { name: /what did you eat/i }), { target: { value: 'granola' } })
    fireEvent.click(screen.getByRole('button', { name: 'Estimate' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Save to My foods' }))
    expect(screen.getByRole('button', { name: 'Remove from My foods' })).toBeTruthy()
    expect(useStore.getState().foods).toMatchObject([{ name: 'Granola', grams: 40, kcal: 180 }])
    expect(useStore.getState().entries).toEqual([])

    fireEvent.click(screen.getByRole('tab', { name: 'Search' }))
    fireEvent.click(screen.getByRole('button', { name: /^Granola/ }))
    expect(useStore.getState().entries).toMatchObject([{ name: 'Granola', amount: '40 g', kcal: 180, source: 'ai' }])
  })
})

describe('Tabs', () => {
  it('keeps what was typed when switching tabs and back', () => {
    render(<AddFood date="2026-12-05" initialMeal="lunch" />)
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
    render(<AddFood date="2026-12-05" initialMeal="lunch" />)
    fireEvent.click(screen.getByRole('tab', { name: 'Search' }))
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'egg whole' } })
    fireEvent.click(screen.getByRole('button', { name: /^Egg, whole \(large\)/ }))
    // Picking a search result opens the amount step; nothing is logged until Add.
    expect(useStore.getState().entries).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(useStore.getState().entries).toMatchObject([{ amount: '1 egg (55 g)', kcal: 79 }])
  })
})

describe('Default amount', () => {
  const pickCottage = () => {
    render(<AddFood date="2026-12-05" initialMeal="lunch" />)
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

  it('shows a food eaten before once, and its pencil starts on the portion eaten last time', () => {
    const old = { id: 'a', date: '2026-12-04', meal: 'lunch', name: 'Cottage cheese 5%', source: 'db' } as const
    useStore.setState({
      entries: [{ ...old, amount: '1 tub (180 g)', kcal: 180, protein: 0, carbs: 0, fat: 0, createdAt: 1 }],
    })
    render(<AddFood date="2026-12-05" initialMeal="lunch" />)
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'cottage' } })
    // The built-in food of the same name is not listed again under the history row.
    expect(screen.getAllByRole('button', { name: /^Cottage cheese 5%/ })).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Set amount: Cottage cheese 5%' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(useStore.getState().entries.at(-1)).toMatchObject({ amount: '1 tub (180 g)', kcal: 180 })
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
    render(<AddFood date="2026-12-05" initialMeal="lunch" />)
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'cottage' } })
    expect(screen.queryByRole('button', { name: /^Salmon/ })).toBeNull()
    fireEvent.click(screen.getAllByRole('button', { name: /^Cottage cheese 5%/ })[0]!)
    expect(useStore.getState().entries.at(-1)).toMatchObject({ date: '2026-12-05', amount: '180 g', kcal: 176 })
  })
})

describe('Counted foods', () => {
  const challah = { id: 'c', date: '2026-12-04', meal: 'lunch', name: 'Challah', source: 'ai', createdAt: 1 } as const
  const values = { kcal: 240, protein: 6, carbs: 45, fat: 3.6 }

  it('counts a food logged in slices one slice at a time', () => {
    useStore.setState({ entries: [{ ...challah, ...values, amount: '3 slices' }] })
    render(<AddFood date="2026-12-05" initialMeal="lunch" />)
    fireEvent.click(screen.getByRole('button', { name: 'Set amount: Challah' }))
    expect(screen.getByRole('textbox', { name: 'slices' })).toHaveProperty('value', '3')
    fireEvent.click(screen.getByRole('radio', { name: '2' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(useStore.getState().entries.at(-1)).toMatchObject({ amount: '2 slices', kcal: 160 })
  })

  it('opens the amount typed in search, ready to confirm', () => {
    useStore.setState({ entries: [{ ...challah, ...values, amount: '3 slices' }] })
    render(<AddFood date="2026-12-05" initialMeal="lunch" />)
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '1 slice challah' } })
    fireEvent.click(screen.getByRole('button', { name: /^Challah/ }))
    expect(useStore.getState().entries).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(useStore.getState().entries.at(-1)).toMatchObject({ amount: '1 slice', kcal: 80 })
  })
})

describe('A count typed in search', () => {
  const cashew = { id: 'k', date: '2026-12-04', meal: 'snack', name: 'קשיו', source: 'ai', createdAt: 1 } as const

  it('counts nuts logged by weight in pieces of a typical weight', () => {
    // Logged as 5 g before: "5 קשיו" is 5 pieces of 1.5 g, not 5 times the 5 g.
    useStore.setState({ entries: [{ ...cashew, amount: '5 g', kcal: 30, protein: 1, carbs: 1.5, fat: 2.5 }] })
    render(<AddFood date="2026-12-05" initialMeal="snack" />)
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '5 קשיו' } })
    fireEvent.click(screen.getByRole('button', { name: /^קשיו/ }))
    expect(screen.getByRole('textbox', { name: 'Grams' })).toHaveProperty('value', '7.5')
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(useStore.getState().entries.at(-1)).toMatchObject({ amount: '5 units (7.5 g)', kcal: 45 })
  })

  it('offers the AI when the weight of one is unknown', async () => {
    // Tzameret lists the food per 100 g, with no unit to count it in.
    const food = { Code: 9999, shmmitzrach: 'פירות יער', english_name: 'Mystery berries', food_energy: 50 }
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) =>
      Response.json({ result: { records: (typeof url === 'string' ? url : '').includes('c3cb0630') ? [food] : [] } }),
    )
    render(<AddFood date="2026-12-05" initialMeal="snack" />)
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '3 mystery berries' } })
    fireEvent.click(await screen.findByRole('button', { name: /^Mystery berries/ }, { timeout: 2000 }))
    fireEvent.click(await screen.findByRole('button', { name: 'Estimate with AI' }))
    expect(screen.getByRole('textbox', { name: /what did you eat/i })).toHaveProperty('value', '3 Mystery berries')
  })
})

describe('Adding the same food again', () => {
  it('shows ×N on its row and in the Added bar', () => {
    const old = { date: '2026-12-04', meal: 'lunch', source: 'db', protein: 0, carbs: 0, fat: 0 } as const
    useStore.setState({ entries: [{ ...old, id: 'a', name: 'Egg', amount: '1 egg', kcal: 79, createdAt: 1 }] })
    render(<AddFood date="2026-12-05" initialMeal="lunch" />)
    const egg = () => screen.getByRole('button', { name: /^Egg/ })
    fireEvent.click(egg())
    expect(egg().textContent).not.toContain('×')
    fireEvent.click(egg())
    fireEvent.click(egg())
    expect(egg().textContent).toContain('×3')
    expect(screen.getByText('✓ Added Egg ×3')).toBeTruthy()
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove one Egg' })[0]!)
    expect(egg().textContent).toContain('×2')
  })

  it("keeps each meal's added foods apart and removes one from its chip", () => {
    const old = { date: '2026-12-04', meal: 'lunch', source: 'db', protein: 0, carbs: 0, fat: 0 } as const
    useStore.setState({ entries: [{ ...old, id: 'a', name: 'Egg', amount: '1 egg', kcal: 79, createdAt: 1 }] })
    render(<AddFood date="2026-12-05" initialMeal="lunch" />)
    fireEvent.click(screen.getByRole('button', { name: /^Egg/ }))
    expect(screen.getByText('✓ Added Egg')).toBeTruthy()
    fireEvent.click(screen.getByRole('radio', { name: 'Dinner' }))
    expect(screen.queryByText('✓ Added Egg')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Remove Egg' })).toBeNull()
    fireEvent.click(screen.getByRole('radio', { name: 'Lunch' }))
    fireEvent.click(screen.getByRole('button', { name: 'Remove Egg' }))
    expect(useStore.getState().entries).toHaveLength(1)
  })
})

describe('Added bar', () => {
  it('edits an added food from its chip and removes it with ×', async () => {
    const old = { date: '2026-12-04', meal: 'lunch', source: 'db', protein: 0, carbs: 0, fat: 0 } as const
    useStore.setState({ entries: [{ ...old, id: 'a', name: 'Egg', amount: '1 egg', kcal: 79, createdAt: 1 }] })
    render(<AddFood date="2026-12-05" initialMeal="lunch" />)
    fireEvent.click(screen.getByRole('button', { name: /^Egg/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Edit entry: Egg' }))
    fireEvent.change(await screen.findByRole('textbox', { name: 'Amount' }), { target: { value: '2 eggs' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(useStore.getState().entries.find((e) => e.date === '2026-12-05')).toMatchObject({ amount: '2 eggs' })
    fireEvent.click(screen.getByRole('button', { name: 'Remove Egg' }))
    expect(useStore.getState().entries).toHaveLength(1)
    expect(screen.queryByRole('button', { name: 'Edit entry: Egg' })).toBeNull()
  })
})

describe('Food by link', () => {
  it('reads the page through the server and adds it by weight', async () => {
    vi.mocked(fetch).mockImplementation(async (url) =>
      url === '/api/page'
        ? Response.json({
            name: 'Hummus',
            text: '',
            nutrition: { kcal: 280, protein: 8, carbs: 14, fat: 21, fiber: 6, basis: 'g100' },
          })
        : new Response(null, { status: 204 }),
    )
    render(<AddFood date="2026-12-05" initialMeal="lunch" />)
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'https://shop.example/hummus' } })
    fireEvent.click(await screen.findByRole('button', { name: /^Hummus/ }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Grams' }), { target: { value: '50' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(useStore.getState().entries).toMatchObject([{ name: 'Hummus', amount: '50 g', kcal: 140, protein: 4 }])
  })

  it('hands the page text to Describe when it has no values', async () => {
    vi.mocked(fetch).mockImplementation(async (url) =>
      url === '/api/page'
        ? Response.json({ name: 'Pasta bake', text: 'Serves 4. 600 g pasta…', nutrition: null })
        : new Response(null, { status: 204 }),
    )
    render(<AddFood date="2026-12-05" initialMeal="lunch" />)
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'www.recipes.example/bake' } })
    fireEvent.click(await screen.findByRole('button', { name: 'Estimate from the page' }))
    expect(screen.getByDisplayValue(/Pasta bake\s+Serves 4/)).toBeTruthy()
  })
})

describe('History amount', () => {
  it('opens the gram picker from a history row', () => {
    const old = { date: '2026-12-04', meal: 'lunch', source: 'db', protein: 0, carbs: 0, fat: 0 } as const
    useStore.setState({ entries: [{ ...old, id: 'a', name: 'Rice', amount: '200 g', kcal: 260, createdAt: 1 }] })
    render(<AddFood date="2026-12-05" initialMeal="lunch" />)
    fireEvent.click(screen.getByRole('button', { name: 'Set amount: Rice' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Grams' }), { target: { value: '100' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(useStore.getState().entries.find((e) => e.id !== 'a')?.kcal).toBe(130)
  })

  it('shows the amount as its own page without meals or tabs, and Back returns to the same search', () => {
    const old = { date: '2026-12-04', meal: 'lunch', source: 'db', protein: 0, carbs: 0, fat: 0 } as const
    useStore.setState({ entries: [{ ...old, id: 'a', name: 'Rice', amount: '200 g', kcal: 260, createdAt: 1 }] })
    render(<AddFood date="2026-12-05" initialMeal="lunch" />)
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Ri' } })
    fireEvent.click(screen.getByRole('button', { name: 'Set amount: Rice' }))
    expect(screen.queryByRole('tab')).toBeNull()
    expect(screen.queryByRole('searchbox')).toBeNull()
    expect(screen.getByRole('heading', { name: 'Rice' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Back to search' }))
    expect(screen.getByRole<HTMLInputElement>('searchbox').value).toBe('Ri')
  })
})

describe('gramsIn', () => {
  it('finds the weight wherever it sits in the amount', () => {
    expect(gramsIn('250 g')).toBe(250)
    expect(gramsIn('1 tub (250 g)')).toBe(250)
    expect(gramsIn('16 ג׳')).toBe(16)
    expect(gramsIn('30 גרם, כרוטב')).toBe(30)
    expect(gramsIn('1 serving')).toBeUndefined()
  })
})

describe('Barcode scan', () => {
  it('looks up a scanned barcode in Open Food Facts', async () => {
    const stop = vi.fn<() => void>()
    vi.stubGlobal('navigator', {
      mediaDevices: { getUserMedia: () => Promise.resolve({ getTracks: () => [{ stop }] }) },
    })
    vi.stubGlobal(
      'BarcodeDetector',
      class {
        static getSupportedFormats = () => Promise.resolve(['ean_13'])
        detect = () => Promise.resolve([{ rawValue: '7290004131074' }])
      },
    )
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
    vi.spyOn(HTMLMediaElement.prototype, 'readyState', 'get').mockReturnValue(4)
    const fetchMock = vi.mocked(fetch)
    try {
      render(<AddFood date="2026-12-05" initialMeal="lunch" />)
      fireEvent.click(screen.getByRole('tab', { name: 'Search' }))
      fireEvent.click(screen.getByRole('button', { name: 'Scan barcode' }))
      await vi.waitFor(() => expect(screen.getByRole('searchbox')).toHaveProperty('value', '7290004131074'))
      expect(stop).toHaveBeenCalled()
      expect(
        fetchMock.mock.calls.map(([u]) => (typeof u === 'string' ? u : u instanceof URL ? u.href : u.url)),
      ).toContainEqual(expect.stringContaining('/api/v2/product/7290004131074.json'))
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
