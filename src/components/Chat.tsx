import { useCallback, useEffect, useRef, useState } from 'react'
import { Form, ToggleButton } from 'react-aria-components'
import { z } from 'zod/mini'
import { DEFAULT_MODELS, useStore } from '../store'
import { useT } from '../lib/i18n'
import { askAi, askSystemPrompt, type Agent, type ChatMessage } from '../lib/ai/chat'
import { aiErrorMessage } from '../lib/aiErrors'
import type { DictKey } from '../lib/i18n'
import { hasKey } from '../lib/ai/core'
import { uid } from '../lib/uid'
import { AiSettings } from './AiSettings'
import { TextField } from './Field'
import { Button } from './Button'
import { ConfirmDialog } from './ConfirmDialog'
import { Sheet } from './Sheet'
import { Icon } from './ui'
import s from './AskSheet.module.css'

/** How long an answer may take to start before the chat says it's slow. */
const SLOW_MS = 8000
/** Leaves room in the provider's context for the prompt, tool definitions and results. */
const HISTORY_CHARS = 24_000

/** What the chat shows: what was said, and a note when the model used a tool. */
const transcriptItem = z.union([
  z.object({ role: z.enum(['user', 'assistant']), text: z.string() }),
  z.object({ tool: z.enum(['read', 'write']), name: z.string(), detail: z.string() }),
])
const transcript = z.object({ id: z.string(), items: z.array(transcriptItem) })
type Transcript = z.infer<typeof transcript>
type Item = z.infer<typeof transcriptItem>
const EMPTY: Transcript = { id: '', items: [] }

function loadTranscript(key?: string) {
  if (key) {
    try {
      const saved = transcript.safeParse(JSON.parse(localStorage.getItem(key) ?? 'null'))
      if (saved.success) return saved.data
    } catch {
      // Storage can be unavailable or contain invalid JSON.
    }
  }
  return EMPTY
}

function saveTranscript(key: string, value: Transcript) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

/** Serialize updates from same-account tabs where the browser supports Web Locks. */
async function updateTranscript<T>(key: string | undefined, update: () => T): Promise<T> {
  return key && navigator.locks ? navigator.locks.request(key, update) : update()
}

function recentHistory(history: ChatMessage[], budget: number) {
  let start = history.length
  for (let i = history.length - 1; i >= 0; i--) {
    const item = history[i]!
    budget -= item.text.length
    if (budget < 0) break
    if (item.role === 'user') start = i
  }
  return history.slice(start)
}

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
  goSettings,
  storageKey,
}: {
  /** Asked once on open; omit for an open chat that waits for the person's own question. */
  question?: string
  /** The diary as one summary, sent with every question; used when there are no `agent` tools. */
  data?: () => unknown
  /** Tools the model calls to look things up and change the diary, with the prompt that tells it how. */
  agent?: { system: () => string; tools: Agent['tools']; run: Agent['run'] }
  /** Adds a shortcut to Settings in the provider sheet (the Ask page). */
  goSettings?: () => void
  /** An account-specific key for Ask AI. Chats started by Insights are temporary. */
  storageKey?: string
}) {
  const { t, lang } = useT()
  const settings = useStore((st) => st.settings)
  const modelLabel =
    settings.provider === 'free'
      ? t('askChipFree')
      : settings.models[settings.provider] || DEFAULT_MODELS[settings.provider]
  const [{ id, items }, setTranscript] = useState(() => loadTranscript(storageKey))
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  /** What the model has written so far in this turn, while it streams in. */
  const [partial, setPartial] = useState('')
  const [error, setError] = useState('')
  /** Set when an answer is slow to start, so the wait doesn't look like a hang. */
  const [slow, setSlow] = useState(false)
  /** The tools toggle in the input: off, the model only talks and can't read or change the diary. Kept for this chat. */
  const [toolsOn, setToolsOn] = useState(true)
  const [config, setConfig] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)
  /** The instructions, built once per mode (with tools, without) so the diary summary is the one from when it opened. */
  const system = useRef<{ tools?: string; plain?: string }>({})
  const end = useRef<HTMLDivElement>(null)
  const accessRevision = useRef(0)
  const conversationRevision = useRef(0)
  const storageFailed = useRef(false)

  const resetTurn = useCallback(() => {
    conversationRevision.current += 1
    system.current = {}
    setConfirmClear(false)
    setDraft('')
    setPartial('')
    setError('')
    setBusy(false)
    setSlow(false)
  }, [])

  useEffect(() => {
    if (!storageKey) return undefined
    const sync = (event: StorageEvent) => {
      if (event.key !== storageKey && event.key !== null) return
      const saved = loadTranscript(storageKey)
      if (saved.id !== id) resetTurn()
      setTranscript(saved)
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [id, resetTurn, storageKey])

  const clear = () => {
    resetTurn()
    void updateTranscript(storageKey, () => {
      // A new ID stops replies in other tabs from restoring the old conversation.
      const empty = { id: uid(), items: [] }
      if (storageKey) storageFailed.current = !saveTranscript(storageKey, empty)
      setTranscript(empty)
    })
  }

  const append = (item: Item, isCurrent: () => boolean) =>
    updateTranscript(storageKey, () => {
      if (!isCurrent()) return false
      if (storageKey && !storageFailed.current) {
        const saved = loadTranscript(storageKey)
        if (saved.id !== id) return false
        const next = { id, items: [...saved.items, item] }
        if (saveTranscript(storageKey, next)) {
          setTranscript(next)
          return true
        }
        storageFailed.current = true
      }
      setTranscript((current) => ({ ...current, items: [...current.items, item] }))
      return true
    })

  const send = async (text: string, history: ChatMessage[]) => {
    const q = text.trim()
    if (!q) return
    const live = agent && toolsOn ? agent : undefined
    const account = useStore.getState().user
    const revision = accessRevision.current
    const conversation = conversationRevision.current
    const isCurrent = () => {
      const state = useStore.getState()
      return (
        end.current !== null &&
        conversation === conversationRevision.current &&
        state.user === account &&
        state.status === 'ready'
      )
    }
    const prompt = live
      ? (system.current.tools ??= live.system())
      : (system.current.plain ??= askSystemPrompt(
          lang,
          data?.() ?? { note: 'Tools are off: the diary is not available in this chat.' },
        ))
    const message = { role: 'user', text: q } as const
    const context = storageKey ? recentHistory(history, HISTORY_CHARS - prompt.length - q.length) : history
    const next = [...context, message]
    setDraft('')
    setError('')
    setBusy(true)
    try {
      if (!(await append(message, isCurrent))) return
      const answer = await askAi(
        settings,
        prompt,
        next,
        live
          ? {
              tools: live.tools,
              run: async (name, args) => {
                // A delayed response must not act after the chat is cleared or diary access changes.
                if (
                  !isCurrent() ||
                  revision !== accessRevision.current ||
                  (storageKey && !storageFailed.current && loadTranscript(storageKey).id !== id)
                )
                  throw new Error(t('askStopped'))
                const r = await live.run(name, args)
                const write = live.tools.find((x) => x.name === name)?.write === true
                // "Added food" only when it was: a refused change is the model's to explain or try again.
                if (write && r.isError) return r
                await append({ tool: write ? 'write' : 'read', name, detail: callDetail(args) }, isCurrent)
                return r
              },
            }
          : undefined,
        (value) => {
          if (isCurrent()) setPartial(value)
        },
      )
      await append({ role: 'assistant', text: answer }, isCurrent)
    } catch (e) {
      if (isCurrent()) setError(aiErrorMessage(e, t))
    } finally {
      if (isCurrent()) {
        setPartial('')
        setBusy(false)
      }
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
    // oxlint-disable-next-line react-hooks/exhaustive-deps, react/exhaustive-effect-dependencies -- runs once per open
  }, [])

  // When the screen changes size (a phone's keyboard opens or closes, the nav comes back), the input can land on the
  // newest lines: bring them back above it.
  const said = useRef(0)
  useEffect(() => {
    said.current = messages.length
  }, [messages.length])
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
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- partial and slow change the last line's height
  }, [items, busy, error, partial, slow])

  return (
    <div className={s.chat}>
      <div className={`${s.log} selectable`} aria-live="polite">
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
        {!question && toolsOn && messages.length === 0 && !busy && (
          <div className={s.starters}>
            <p className="muted">{t('askOpenHint')}</p>
            {agent &&
              !draft &&
              (['askProtein', 'askWeek'] as const).map((key) => (
                <Button
                  key={key}
                  onPress={() => {
                    setDraft(t(key))
                    end.current?.previousElementSibling?.querySelector('textarea')?.focus()
                  }}
                >
                  {t(key)} <Icon name="next" size={16} />
                </Button>
              ))}
          </div>
        )}
        {/* At the bottom, right above the question box, until the first question. */}
        {agent && items.length === 0 && !busy && (
          <p className={`${s.note} ${s.intro} muted small`}>{t(toolsOn ? 'askIntro' : 'askPrivate')}</p>
        )}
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
        <div className={s.composer}>
          <TextField
            label={t('askLabel')}
            hideLabel
            value={draft}
            onChange={setDraft}
            placeholder={t(question || messages.length ? 'askPlaceholder' : 'askStart')}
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
          {/* Provider, model and tools live in the input, like other chat apps. */}
          <div className={s.bar}>
            <Button
              className={`${s.chip} ${hasKey(settings) ? '' : s.chipWarn}`}
              preventFocusOnPress
              onPress={() => setConfig(true)}
              aria-label={`${modelLabel} — ${t('askKey')}`}
            >
              <Icon name="gear" size={16} />
              <span className={s.chipText} dir={settings.provider === 'free' ? undefined : 'ltr'}>
                {modelLabel}
              </span>
            </Button>
            {agent && (
              <ToggleButton
                className={s.chip}
                isSelected={toolsOn}
                onChange={(on) => {
                  accessRevision.current += 1
                  setToolsOn(on)
                }}
                preventFocusOnPress
                aria-label={`${t('askToolsChip')} — ${t('askToolsToggle')}`}
              >
                <Icon name="plug" size={16} />
                <span className={s.chipText}>{t('askToolsChip')}</span>
              </ToggleButton>
            )}
            {storageKey && items.length > 0 && (
              <Button className="icon-btn small" onPress={() => setConfirmClear(true)} aria-label={t('askClear')}>
                <Icon name="trash" size={16} />
              </Button>
            )}
            {/* Keeps the focus (and a phone's keyboard) in the field, so the layout doesn't jump under the finger. */}
            <Button
              type="submit"
              className={`icon-btn ${s.send}`}
              preventFocusOnPress
              isDisabled={busy || !draft.trim()}
              aria-label={t('askSend')}
            >
              <Icon name="next" />
            </Button>
          </div>
        </div>
      </Form>
      <ConfirmDialog
        question={
          confirmClear
            ? { title: t('askClear'), message: t('askClearConfirm'), action: t('askClear'), run: clear }
            : null
        }
        onClose={() => setConfirmClear(false)}
      />
      <Sheet open={config} onClose={() => setConfig(false)} title={t('askKey')}>
        <div className="form">
          <AiSettings />
          {goSettings && (
            <Button
              className="btn soft"
              onPress={() => {
                setConfig(false)
                goSettings()
              }}
            >
              {t('askOpenSettings')}
            </Button>
          )}
        </div>
      </Sheet>
      {/* Below the input: scrolling it into view shows the newest line above the input, never under it. */}
      <div ref={end} className={s.end} />
    </div>
  )
}
