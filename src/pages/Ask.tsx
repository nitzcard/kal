import { useT } from '../lib/i18n'
import { agentSystemPrompt } from '../lib/ai/chat'
import { appAgent } from '../lib/appAgent'
import { todayKey } from '../lib/date'
import { Chat } from '../components/Chat'
import { PageTitle } from '../components/PageTitle'
import { QuickActions } from '../components/QuickActions'
import s from './Ask.module.css'

/**
 * The Ask AI page (`/ask`): an open chat about the diary that can also change it. The model uses tools
 * (src/lib/tools/) to look up just the days it needs and to edit the diary, with every provider, the free one too.
 * Nothing is kept once the page is left. Provider, model and the tools switch sit inside the question box.
 */
export default function Ask({ goSettings }: { goSettings: () => void }) {
  const { t, lang } = useT()
  return (
    <div className={`page ${s.page}`}>
      <div className="row">
        <PageTitle>{t('askPanelTitle')}</PageTitle>
        <QuickActions />
      </div>
      <Chat agent={{ system: () => agentSystemPrompt(lang, todayKey()), ...appAgent }} goSettings={goSettings} />
    </div>
  )
}
