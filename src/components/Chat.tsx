import { useEffect, useRef, useState } from 'react'
import { Form } from 'react-aria-components'
import { useStore } from '../store'
import { useT } from '../lib/i18n'
import { askAi, askSystemPrompt, type Agent, type ChatMessage } from '../lib/ai/chat'
import { aiErrorMessage } from '../lib/aiErrors'
import type { DictKey } from '../lib/i18n'
import { TextField } from './Field'
import { Button } from './Button'
import { Icon } from './ui'
import s from './AskSheet.module.css'

/** How long an answer may take to start before the chat says it's slow. */
const SLOW_MS = 8000

/** What the chat shows: what was said, and a note when the model used a tool. */
type Item = ChatMessage | { tool: 'read' | 'write'; name: string; detail: string }

/** The note shown when the model uses a tool: which one, and what for. */
const TOOL_NOTE: Record<string, DictKey> = {
  get_day: 'askToolGetDay',
  get_period: 'askToolGetPeriod',
  find_foods: 'askToolFindFoods',
  get_weights: 'askToolGetWeights',
  get_profile: 'askToolGetProfile',
  find_studies: 'askToolFindStudies',
  get_study: 'askToolGetStudy',
  add_food: 'askToolAddFood',
  update_food: 'askToolUpdateFood',
  delete_food: 'askToolDeleteFood',
  log_weight: 'askToolLogWeight',
  delete_weight: 'askToolDeleteWeight',
  set_day_thoughts: 'askToolSetDayThoughts',
  update_profile: 'askToolUpdateProfile',
}

/** The part of a call a person recognises: its date, food name or search words. */
const callDetail = (args: unknown) => {
  if (!args || typeof args !== 'object') return ''
  const a: Record<string, unknown> = { ...args }
  const parts = [a.name, a.query, a.date ?? a.from, a.kg].filter((x) => typeof x === 'string' || typeof x === 'number')
  return parts.join(' · ')
}

export function Chat({
  question,
  data,
  agent,
}: {
  /** Asked once on open; omit for an open chat that waits for the person's own question. */
  question?: string
  /** The diary as one summary, sent with every question; used when there are no `agent` tools. */
  data?: () => unknown
  /** Tools the model calls to look things up and change the diary, with the prompt that tells it how. */
  agent?: { system: () => string; tools: Agent['tools']; run: Agent['run'] }
}) {
  const { t, lang } = useT()
  const settings = useStore((st) => st.settings)
  const [items, setItems] = useState<Item[]>([])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  /** What the model has written so far in this turn, while it streams in. */
  const [partial, setPartial] = useState('')
  const [error, setError] = useState('')
  /** Set when an answer is slow to start, so the wait doesn't look like a hang. */
  const [slow, setSlow] = useState(false)
  const system = useRef<string | null>(null)
  const end = useRef<HTMLDivElement>(null)

  const send = async (text: string, history: ChatMessage[]) => {
    const q = text.trim()
    if (!q) return
    system.current ??= agent ? agent.system() : askSystemPrompt(lang, data?.())
    const next: ChatMessage[] = [...history, { role: 'user', text: q }]
    setItems((it) => [...it, { role: 'user', text: q }])
    setDraft('')
    setError('')
    setBusy(true)
    try {
      const answer = await askAi(
        settings,
        system.current,
        next,
        agent
          ? {
              tools: agent.tools,
              run: async (name, args) => {
                const r = await agent.run(name, args)
                const write = agent.tools.find((x) => x.name === name)?.write === true
                setItems((it) => [...it, { tool: write ? 'write' : 'read', name, detail: callDetail(args) }])
                return r
              },
            }
          : undefined,
        setPartial,
      )
      setItems((it) => [...it, { role: 'assistant', text: answer }])
    } catch (e) {
      setError(aiErrorMessage(e, t))
    } finally {
      setPartial('')
      setBusy(false)
    }
  }
  const messages = items.filter((x) => 'role' in x)
  const submit = () => {
    if (!busy) void send(draft, messages)
  }

  // The first question goes out once, when the sheet opens.
  const asked = useRef(false)
  useEffect(() => {
    if (asked.current || !question) return
    asked.current = true
    void send(question, [])
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- runs once per open
  }, [])

  // When the screen changes size (a phone's keyboard opens or closes, the nav comes back), the input can land on the
  // newest lines: bring them back above it.
  const said = useRef(0)
  said.current = messages.length
  useEffect(() => {
    let frame = 0
    const follow = () => {
      cancelAnimationFrame(frame)
      if (!said.current) return
      frame = requestAnimationFrame(() => end.current?.scrollIntoView({ block: 'end' }))
    }
    const form = end.current?.previousElementSibling
    window.visualViewport?.addEventListener('resize', follow)
    window.addEventListener('resize', follow)
    form?.addEventListener('focusin', follow)
    form?.addEventListener('focusout', follow)
    return () => {
      cancelAnimationFrame(frame)
      window.visualViewport?.removeEventListener('resize', follow)
      window.removeEventListener('resize', follow)
      form?.removeEventListener('focusin', follow)
      form?.removeEventListener('focusout', follow)
    }
  }, [])

  // The question box grows with its lines: the light/dark and feedback buttons above it (on a phone) move up with it.
  useEffect(() => {
    const box = end.current?.previousElementSibling?.querySelector('textarea')
    if (!box || typeof ResizeObserver === 'undefined') return undefined
    const root = document.documentElement.style
    const grow = new ResizeObserver(() => {
      const extra = Math.max(0, Math.round(box.offsetHeight - parseFloat(getComputedStyle(box).minHeight)))
      if (extra) root.setProperty('--ask-input-grow', `${extra}px`)
      else root.removeProperty('--ask-input-grow')
    })
    grow.observe(box)
    return () => {
      grow.disconnect()
      root.removeProperty('--ask-input-grow')
    }
  }, [])

  // A free or busy model can take a while before its first word: after SLOW_MS say so.
  useEffect(() => {
    const timer = busy && !partial ? setTimeout(() => setSlow(true), SLOW_MS) : undefined
    return () => {
      clearTimeout(timer)
      setSlow(false)
    }
  }, [busy, partial])

  // Follow the newest line; an empty chat stays where it is (the page starts at its top).
  useEffect(() => {
    if (items.length || busy || error) end.current?.scrollIntoView({ block: 'end' })
  }, [items, busy, error, partial, slow])

  return (
    <div className={s.chat}>
      <div className={`${s.log} selectable`} aria-live="polite">
        {agent && <p className={`${s.note} muted small`}>{t('askIntro')}</p>}
        {items.map((m, i) =>
          'tool' in m ? (
            <p key={i} className={`${s.note} muted small`}>
              {t(TOOL_NOTE[m.name] ?? (m.tool === 'write' ? 'askChanged' : 'askLooked'))}
              {m.detail ? ` (${m.detail})` : ''}
            </p>
          ) : (
            <p key={i} className={m.role === 'user' ? s.user : s.answer} dir="auto">
              {m.text}
            </p>
          ),
        )}
        {!question && messages.length === 0 && !busy && <p className="muted">{t('askOpenHint')}</p>}
        {busy && (
          <p className={`${s.answer} ${partial ? '' : 'muted'}`} dir="auto">
            {partial || t(slow ? 'askSlow' : 'askThinking')}
          </p>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </div>
      <Form
        className={s.input}
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <TextField
          label={t('askLabel')}
          hideLabel
          value={draft}
          onChange={setDraft}
          placeholder={t('askPlaceholder')}
          rows={1}
          className={s.box}
          enterKeyHint="send"
          // Enter sends; Shift+Enter starts a new line (the box grows with it). Not while an IME is composing a word.
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
            e.preventDefault()
            submit()
          }}
        />
        {/* Keeps the focus (and a phone's keyboard) in the field, so the layout doesn't jump under the finger. */}
        <Button
          type="submit"
          className="icon-btn"
          preventFocusOnPress
          isDisabled={busy || !draft.trim()}
          aria-label={t('askSend')}
        >
          <Icon name="next" />
        </Button>
      </Form>
      {/* Below the input: scrolling it into view shows the newest line above the input, never under it. */}
      <div ref={end} className={s.end} />
    </div>
  )
}
