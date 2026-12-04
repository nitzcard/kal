import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { useStore } from '../store'
import EntryForm, { type EntryDraft } from '../pages/EntryForm'
import WeightPage from '../pages/Weight'
import { Sheet } from './Sheet'
import { Segmented } from './Segmented'
import { Switch } from './Switch'

beforeEach(() => {
  localStorage.clear()
  useStore.setState({ entries: [], weights: [], profile: null })
  useStore.getState().setSettings({ lang: 'en' })
})
afterEach(cleanup)

describe('EntryForm validation', () => {
  it('shows linked errors and focuses the first invalid field instead of saving', () => {
    const onSave = vi.fn<(d: EntryDraft) => void>()
    render(<EntryForm onSave={onSave} />)
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(onSave).not.toHaveBeenCalled()
    const name = screen.getByRole('textbox', { name: 'Name' })
    expect(name.getAttribute('aria-invalid')).toBe('true')
    expect(name.getAttribute('aria-required')).toBe('true')
    expect(document.activeElement).toBe(name)
    const errorId = name.getAttribute('aria-describedby') ?? ''
    expect(errorId.split(' ').map((id) => document.getElementById(id)?.textContent)).toContain('Enter a name')
    expect(screen.getByText('Enter calories, or protein, carbs or fat')).toBeTruthy()
  })

  it('saves once the fields are valid, deriving kcal from macros', () => {
    const onSave = vi.fn<(d: EntryDraft) => void>()
    render(<EntryForm onSave={onSave} />)
    fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), { target: { value: 'Eggs' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Protein' }), { target: { value: '12' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ name: 'Eggs', kcal: 48, protein: 12 }))
  })

  it('announces the unit as the field description', () => {
    render(<EntryForm onSave={() => {}} />)
    const kcal = screen.getByRole('textbox', { name: 'Calories' })
    const described = (kcal.getAttribute('aria-describedby') ?? '')
      .split(' ')
      .map((id) => document.getElementById(id)?.textContent)
    expect(described).toContain('kcal')
  })
})

describe('Weight form', () => {
  it('flags an out-of-range weight', () => {
    render(<WeightPage />)
    const kg = screen.getByRole('textbox', { name: 'Weight' })
    fireEvent.change(kg, { target: { value: '5' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(kg.getAttribute('aria-invalid')).toBe('true')
    expect(useStore.getState().weights).toEqual([])
  })
})

describe('Sheet', () => {
  it('is a labelled modal dialog that takes focus and closes on Escape or its close button', async () => {
    const onClose = vi.fn<() => void>()
    render(
      <Sheet open onClose={onClose} title="Add food">
        <button>inside</button>
      </Sheet>,
    )
    const dialog = screen.getByRole('dialog', { name: 'Add food' })
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true))
    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})

describe('Segmented and Switch', () => {
  it('Segmented is a radio group', () => {
    const onChange = vi.fn<(v: string) => void>()
    render(
      <Segmented
        label="Theme"
        value="light"
        onChange={onChange}
        options={[
          { value: 'light', label: 'Light' },
          { value: 'dark', label: 'Dark' },
        ]}
      />,
    )
    expect(screen.getByRole('radiogroup', { name: 'Theme' })).toBeTruthy()
    expect(screen.getByRole('radio', { name: 'Light' }).getAttribute('aria-checked')).toBe('true')
    fireEvent.click(screen.getByRole('radio', { name: 'Dark' }))
    expect(onChange).toHaveBeenCalledWith('dark')
  })

  it('Switch is named by its row text', () => {
    const onChange = vi.fn<(v: boolean) => void>()
    render(
      <Switch checked={false} onChange={onChange}>
        Use measured TDEE
      </Switch>,
    )
    fireEvent.click(screen.getByRole('switch', { name: 'Use measured TDEE' }))
    expect(onChange).toHaveBeenCalledWith(true)
  })
})
