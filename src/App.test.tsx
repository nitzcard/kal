import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import App from './App'
import { WELCOMED_KEY } from './components/Welcome'
import { ErrorBoundary } from './components/ErrorBoundary'
import { useStore } from './store'
import { FAKE_PASSWORD, fakeServer } from './test/fakeServer'

beforeEach(() => {
  vi.stubGlobal('scrollTo', () => {}) // not implemented in jsdom
  localStorage.clear()
  localStorage.setItem(WELCOMED_KEY, '1') // the first-visit welcome has its own tests
  history.replaceState(null, '', '/')
  useStore.setState({ entries: [], weights: [], profile: null, status: 'loading', user: null })
  useStore.getState().setSettings({ lang: 'en' })
})
afterEach(cleanup)

describe('App smoke test', () => {
  it('loads the diary from the server, then switches to settings', async () => {
    render(<App />)
    expect(screen.getByRole('status', { name: 'Loading your diary…' })).toBeTruthy()
    expect((await screen.findAllByText('Breakfast')).length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('link', { name: /settings/i }))
    await vi.waitFor(() => expect(location.pathname).toBe('/settings'))
    expect(await screen.findByText('Signed in as me')).toBeTruthy()
  })

  it('opens Ask AI as its own page from the nav', async () => {
    render(<App />)
    expect((await screen.findAllByText('Breakfast')).length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('link', { name: 'Ask AI' }))
    await vi.waitFor(() => expect(location.pathname).toBe('/ask'))
    expect(await screen.findByRole('heading', { level: 1, name: 'Ask AI' })).toBeTruthy()
    expect(screen.getByRole('textbox', { name: 'Your question' })).toBeTruthy()
  })

  it('asks to sign in without a session, then loads the diary', async () => {
    let signedIn = false
    const server = fakeServer()
    server.intercept((method, path) => {
      if (path === '/api/login' && method === 'POST') signedIn = true
      return path === '/api/diary' && !signedIn ? new Response(null, { status: 401 }) : undefined
    })
    render(<App />)
    const username = await screen.findByLabelText('Username or email')
    const password = screen.getByLabelText('Password')
    expect(password.getAttribute('type')).toBe('password')

    fireEvent.change(username, { target: { value: 'me' } })
    fireEvent.change(password, { target: { value: FAKE_PASSWORD } })
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Sign in' })))
    expect((await screen.findAllByText('Breakfast')).length).toBeGreaterThan(0)

    fireEvent.click(screen.getByRole('link', { name: /settings/i }))
    await act(async () => fireEvent.click(await screen.findByRole('button', { name: 'Sign out' })))
    expect(await screen.findByLabelText('Username or email')).toBeTruthy()
    expect(server.calls).toContain('POST /api/logout')
    expect(useStore.getState()).toMatchObject({ entries: [], user: null })
  })

  it('creates an account from the sign-in screen, and says when the username is taken', async () => {
    let signedIn = false
    let taken = true
    fakeServer().intercept((method, path) => {
      if (path === '/api/register' && method === 'POST') {
        if (taken) return Response.json({ error: 'taken' }, { status: 409 })
        signedIn = true
        return Response.json({ user: 'dana' }, { status: 201 })
      }
      return path === '/api/diary' && !signedIn ? new Response(null, { status: 401 }) : undefined
    })
    render(<App />)
    await screen.findByLabelText('Username or email')
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))
    expect(screen.getByRole('heading', { name: 'Create an account' })).toBeTruthy()
    expect(screen.getByLabelText('Password').getAttribute('autocomplete')).toBe('new-password')
    fireEvent.change(screen.getByLabelText('Username or email'), { target: { value: 'dana' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'pass' } })
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Create account' })))
    expect((await screen.findByRole('alert')).textContent).toBe('That username or email already has an account.')
    taken = false
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Create account' })))
    expect((await screen.findAllByText('Breakfast')).length).toBeGreaterThan(0)
  })

  it.each([
    ['dana@mail', 400, 'badUsername', /^That email doesn’t look right/],
    ['דנה', 400, 'badUsername', /^Choose a username of 4 to 32/],
    ['dana', 400, 'badPassword', /^The password is too short/],
    ['dana', 429, 'locked', /^Too many new accounts/],
  ])('says why signing %s up was refused (%s %s)', async (name, status, error, text) => {
    fakeServer().intercept((_, path) => {
      if (path === '/api/register') return Response.json({ error }, { status })
      return path === '/api/diary' ? new Response(null, { status: 401 }) : undefined
    })
    render(<App />)
    await screen.findByLabelText('Username or email')
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))
    fireEvent.change(screen.getByLabelText('Username or email'), { target: { value: name } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'pass' } })
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Create account' })))
    expect((await screen.findByRole('alert')).textContent).toMatch(text)
  })

  it('says so when the password is wrong', async () => {
    fakeServer().intercept((_, path) => (path === '/api/diary' ? new Response(null, { status: 401 }) : undefined))
    render(<App />)
    fireEvent.change(await screen.findByLabelText('Username or email'), { target: { value: 'me' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'wrong pass' } })
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Sign in' })))
    expect((await screen.findByRole('alert')).textContent).toBe('Wrong username, email or password.')
  })

  it('switches the language from the sign-in screen', async () => {
    fakeServer().intercept((_, path) => (path === '/api/diary' ? new Response(null, { status: 401 }) : undefined))
    render(<App />)
    await screen.findByLabelText('Username or email')
    fireEvent.click(screen.getByRole('button', { name: 'עברית' }))
    expect(await screen.findByRole('heading', { name: 'התחברות לקל' })).toBeTruthy()
    expect(document.documentElement.dir).toBe('rtl')
    expect(useStore.getState().settings.lang).toBe('he')
    fireEvent.click(screen.getByRole('button', { name: 'English' }))
    expect(await screen.findByRole('heading', { name: 'Sign in to Kal' })).toBeTruthy()
    expect(document.documentElement.dir).toBe('ltr')
  })

  it('signed out, the nav offers only Research and Sign in', async () => {
    fakeServer().intercept((_, path) => (path === '/api/diary' ? new Response(null, { status: 401 }) : undefined))
    render(<App />)
    await screen.findByLabelText('Username or email')
    const links = within(screen.getByRole('navigation')).getAllByRole('link')
    expect(links.map((l) => l.textContent)).toEqual(['Research', 'Sign in'])
    expect(links[1]?.getAttribute('aria-current')).toBe('page')
  })

  it('welcomes a first-time visitor once, and remembers it was closed', async () => {
    localStorage.removeItem(WELCOMED_KEY)
    fakeServer().intercept((_, path) => (path === '/api/diary' ? new Response(null, { status: 401 }) : undefined))
    const { unmount } = render(<App />)
    const dialog = await screen.findByRole('dialog', { name: 'What is Kal?' })
    expect(within(dialog).getByText(/MCP/)).toBeTruthy()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Let’s start' }))
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(localStorage.getItem(WELCOMED_KEY)).toBe('1')
    unmount()
    render(<App />)
    await screen.findByLabelText('Username or email')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('does not welcome someone who is signed in', async () => {
    localStorage.removeItem(WELCOMED_KEY)
    render(<App />)
    expect((await screen.findAllByText('Breakfast')).length).toBeGreaterThan(0)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('offers a retry when the server cannot be reached', async () => {
    const server = fakeServer()
    let down = true
    server.intercept(() => (down ? new Response(null, { status: 404 }) : undefined))
    render(<App />)
    await screen.findByText('Can’t reach the server')
    down = false
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Try again' })))
    expect((await screen.findAllByText('Breakfast')).length).toBeGreaterThan(0)
  })

  it('survives a corrupted diary from the server', async () => {
    fakeServer().intercept(() => Response.json({ user: 'me', entries: [{ bogus: true }], weights: 'x', profile: 7 }))
    render(<App />)
    expect((await screen.findAllByText('Breakfast')).length).toBeGreaterThan(0)
    expect(useStore.getState().entries).toEqual([])
  })

  it('shows a recovery screen instead of a blank page on a render error', () => {
    const Boom = () => {
      throw new Error('kaboom')
    }
    const original = console.error
    console.error = () => {}
    try {
      render(
        <ErrorBoundary>
          <Boom />
        </ErrorBoundary>,
      )
    } finally {
      console.error = original
    }
    expect(screen.getByRole('alert').textContent).toContain('kaboom')
  })
})
