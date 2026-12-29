import { useT } from '../lib/i18n'
import { agentSystemPrompt } from '../lib/ai/chat'
import { appAgent } from '../lib/appAgent'
import { todayKey } from '../lib/date'
import { useStore } from '../store'
import { Chat } from '../components/Chat'
import { PageTitle } from '../components/PageTitle'
import { QuickActions } from '../components/QuickActions'
import s from './Ask.module.css'

/**
 * The Ask AI page (`/ask`): an open chat about the diary that can also change it. The model uses tools
 * (src/lib/tools/) to look up just the days it needs and to edit the diary, with every provider, the free one too.
 * The conversation is saved in this browser for the signed-in account.
 */
export default function Ask({ goSettings }: { goSettings: () => void }) {
  const { t, lang } = useT()
  const user = useStore((st) => st.user)
  return (
    <div className={`page ${s.page}`}>
      <div className="row">
        <PageTitle>{t('askPanelTitle')}</PageTitle>
        <QuickActions />
      </div>
      <Chat
        key={user}
        storageKey={user ? `kal-ask-v1:${user}` : undefined}
        agent={{ system: () => agentSystemPrompt(lang, todayKey()), ...appAgent }}
        goSettings={goSettings}
      />
    </div>
  )
}
