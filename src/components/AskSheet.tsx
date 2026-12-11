import { lazy, Suspense } from 'react'
import { loadChat } from '../lib/lazyParts'
import { Sheet } from './Sheet'

const Chat = lazy(async () => ({ default: (await loadChat()).Chat }))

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
      {open && (
        <Suspense fallback={null}>
          <Chat question={question} data={data} />
        </Suspense>
      )}
    </Sheet>
  )
}
