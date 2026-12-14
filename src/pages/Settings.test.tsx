import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { useStore } from '../store'
import { todayKey } from '../lib/date'
import SettingsPage from './Settings'

beforeEach(() => {
  localStorage.clear()
  useStore.setState({ entries: [], weights: [], foods: [], profile: null, user: null })
  useStore.getState().setSettings({ lang: 'en' })
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 204 }))
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const field = (name: string) => screen.getByRole('textbox', { name })
const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } })

describe('Settings profile', () => {
  it('saves the profile and the first weigh-in, and only once both are valid', () => {
    render(<SettingsPage />)
    const save = screen.getByRole('button', { name: 'Save' })
    expect(save).toHaveProperty('disabled', true)
    type('Current weight (kg)', '80')
    type('Height (cm)', '181')
    fireEvent.click(save)
    expect(useStore.getState().profile).toMatchObject({ heightCm: 181, goal: 'lose' })
    expect(useStore.getState().weights).toEqual([{ date: todayKey(), kg: 80 }])
    expect(screen.getByText('Saved ✓')).toBeTruthy()
  })

  it('erasing all data brings the form back to the defaults', () => {
    useStore.setState({
      profile: { sex: 'female', birthYear: 1990, heightCm: 160, activity: 'light', goal: 'maintain', rate: 0.5 },
    })
    render(<SettingsPage />)
    expect(field('Height (cm)')).toHaveProperty('value', '160')
    fireEvent.click(screen.getByRole('button', { name: 'Erase all data' }))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Erase all data' }))
    expect(useStore.getState().profile).toBeNull()
    expect(field('Height (cm)')).toHaveProperty('value', '175')
  })
})

describe('Settings docs link', () => {
  it('links to the docs page', () => {
    render(<SettingsPage />)
    expect(screen.getByRole('link', { name: 'Docs' }).getAttribute('href')).toBe('/docs')
  })
})
