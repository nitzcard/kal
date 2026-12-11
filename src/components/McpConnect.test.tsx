import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test'
import { useStore } from '../store'
import { fakeServer } from '../test/fakeServer'
import { McpConnect } from './McpConnect'

beforeEach(() => useStore.getState().setSettings({ lang: 'en' }))
afterEach(cleanup)

describe('McpConnect', () => {
  it('shows the new address and the whole Claude Code command, ready to copy', async () => {
    fakeServer().intercept((method, path) => {
      if (path !== '/api/mcp-token') return undefined
      return method === 'POST'
        ? Response.json({ token: 'abc123', createdAt: 0 })
        : Response.json({ createdAt: null, write: false })
    })
    render(<McpConnect />)
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Create connection address' })))
    const address = `${location.origin}/mcp/abc123`
    expect(await screen.findByText(address)).toBeTruthy()
    expect(screen.getByText(`claude mcp add --transport http kal ${address}`)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Copy address' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Copy command' })).toBeTruthy()
  })
})
