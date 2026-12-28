import { useCallback, useEffect, useRef, useState } from 'react'
import { NOTE_MAX } from '../../schema'
import { useStore } from '../../store'
import { useT } from '../../lib/i18n'
import { TextField } from '../../components/Field'

/** How long typing must pause before the text is saved. */
export const NOTE_SAVE_MS = 800

/**
 * Thoughts for the day: free text about the day (how hungry, how it went). Saved as typing pauses, when the field
 * loses focus, when the app goes to the background and when the day changes, through the store's save queue, so it
 * also waits out offline spells.
 */
export function DayThoughts({ date }: { date: string }) {
  const { t } = useT()
  const saved = useStore((s) => s.notes.find((n) => n.date === date)?.text ?? '')
  const [text, setText] = useState(saved)
  const focused = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  // What is typed but not yet handed to the store, and for which day.
  const unsaved = useRef<{ date: string; text: string } | null>(null)

  const flush = useCallback(() => {
    clearTimeout(timer.current)
    const pending = unsaved.current
    if (pending === null) return
    unsaved.current = null
    useStore.getState().setNote(pending.date, pending.text)
  }, [])

  // A reload from the server (another device) shows up, unless this field is being edited.
  useEffect(() => {
    if (!focused.current && unsaved.current === null) setText(saved)
  }, [saved])

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    document.addEventListener('visibilitychange', onHide)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      flush()
    }
  }, [flush])

  return (
    <section className="card thoughts">
      <TextField
        label={t('thoughtsTitle')}
        value={text}
        rows={3}
        maxLength={NOTE_MAX}
        placeholder={t('thoughtsPlaceholder')}
        onChange={(v) => {
          setText(v)
          unsaved.current = { date, text: v }
          clearTimeout(timer.current)
          timer.current = setTimeout(flush, NOTE_SAVE_MS)
        }}
        onFocusChange={(on) => {
          focused.current = on
          if (!on) {
            flush()
            setText(useStore.getState().notes.find((n) => n.date === date)?.text ?? '')
          }
        }}
      />
    </section>
  )
}
