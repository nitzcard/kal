import { lazy, Suspense } from 'react'
import type { Lang } from '../types'
import { todayKey } from '../lib/date'
import { useT } from '../lib/i18n'
import { loadChat } from '../lib/lazyParts'
import { Sheet } from './Sheet'

const Chat = lazy(async () => {
  const [{ Chat: Inner }, { appAgent }, { agentSystemPrompt }] = await Promise.all([
    loadChat(),
    import('../lib/appAgent'),
    import('../lib/ai/chat'),
  ])
  return {
    default: (p: { question: string; data: () => unknown; lang: Lang }) => (
      <Inner
        question={p.question}
        agent={{ system: () => agentSystemPrompt(p.lang, todayKey(), p.data()), ...appAgent }}
      />
    ),
  }
})

/**
 * Ask the AI about the diary: opens with an answer to `question`, then takes follow-ups. `data` (a summary from
 * src/lib/insights.ts) goes to the chosen AI provider with the first question, and the model has the app's tools (the
 * same as the Ask AI page) to look up more and to change the diary; nothing is kept once the sheet closes.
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
  const { lang } = useT()
  return (
    <Sheet tall open={open} onClose={onClose} title={title}>
      {open && (
        <Suspense fallback={null}>
          <Chat question={question} data={data} lang={lang} />
        </Suspense>
      )}
    </Sheet>
  )
}
