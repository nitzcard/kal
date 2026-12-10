import { useEffect, useRef, useState } from 'react'
import { Form } from 'react-aria-components'
import { useStore } from '../store'
import { useT } from '../lib/i18n'
import { askAi, askSystemPrompt, supportsTools, type Agent, type ChatMessage } from '../lib/ai'
import { aiErrorMessage } from '../lib/aiErrors'
import { Sheet } from './Sheet'
import { TextField } from './Field'
import { Button } from './Button'
import { Icon } from './ui'
import s from './AskSheet.module.css'

/**
 * Ask the AI about the diary: opens with an answer to `question`, then takes follow-ups. `data` (a summary from
 * src/lib/insights.ts) goes to the chosen AI provider with every question; nothing is kept once the sheet closes.
 */
export function AskSheet({
  open,
  onClose,
  title,
  question,
  data,
}: {
  open: boolean
  onClose: () => void
  title: string
  /** Asked as soon as the sheet opens. */
  question: string
  /** Built when the sheet opens, so it's the diary as it is then. */
  data: () => unknown
}) {
  return (
    <Sheet tall open={open} onClose={onClose} title={title}>
      {open && <Chat question={question} data={data} />}
    </Sheet>
  )
}

/** What the chat shows: what was said, and a note when the model used a tool. */
type Item = ChatMessage | { tool: 'read' | 'write' }

export function Chat({
  question,
  data,
  agent,
  onConfigure,
}: {
  /** Asked once on open; omit for an open chat that waits for the person's own question. */
  question?: string
  /** The diary as one summary, sent with every question; used when there are no `agent` tools (or the provider can't). */
  data: () => unknown
  /** Tools the model calls to look things up and change the diary, with the prompt that tells it how. */
  agent?: { system: () => string; tools: Agent['tools']; run: Agent['run'] }
  /** Shows a key button above the input (the side panel). */
  onConfigure?: () => void
}) {
  const { t, lang } = useT()
  const settings = useStore((st) => st.settings)
  const [items, setItems] = useState<Item[]>([])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  /** What the model has written so far in this turn, while it streams in. */
  const [partial, setPartial] = useState('')
  const [error, setError] = useState('')
  const system = useRef<string | null>(null)
  const end = useRef<HTMLDivElement>(null)

  const useTools = !!agent && supportsTools(settings)
  const send = async (text: string, history: ChatMessage[]) => {
    const q = text.trim()
    if (!q) return
    system.current ??= useTools && agent ? agent.system() : askSystemPrompt(lang, data())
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
        useTools && agent
          ? {
              tools: agent.tools,
              run: async (name, args) => {
                const r = await agent.run(name, args)
                const write = agent.tools.find((x) => x.name === name)?.write === true
                setItems((it) => [...it, { tool: write ? 'write' : 'read' }])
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

  // The first question goes out once, when the sheet opens.
  const asked = useRef(false)
  useEffect(() => {
    if (asked.current || !question) return
    asked.current = true
    void send(question, [])
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- runs once per open
  }, [])

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' })
  }, [items, busy, error, partial])

  return (
    <div className={s.chat}>
      <div className={s.log} aria-live="polite">
        {items.map((m, i) =>
          'tool' in m ? (
            <p key={i} className={`${s.note} muted small`}>
              {t(m.tool === 'write' ? 'askChanged' : 'askLooked')}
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
            {partial || t('askThinking')}
          </p>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div ref={end} />
      </div>
      {onConfigure && (
        <Button className="btn soft small" onPress={onConfigure}>
          <Icon name="gear" size={16} /> {t('askKey')}
        </Button>
      )}
      <Form
        className={s.input}
        onSubmit={(e) => {
          e.preventDefault()
          if (!busy) void send(draft, messages)
        }}
      >
        <TextField
          label={t('askLabel')}
          hideLabel
          value={draft}
          onChange={setDraft}
          placeholder={t('askPlaceholder')}
        />
        <Button type="submit" className="icon-btn" isDisabled={busy || !draft.trim()} aria-label={t('askSend')}>
          <Icon name="next" />
        </Button>
      </Form>
    </div>
  )
}
