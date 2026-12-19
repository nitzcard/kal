import { useState } from 'react'
import { useStore } from '../store'
import { useT } from '../lib/i18n'
import { agentSystemPrompt } from '../lib/ai/chat'
import { appAgent } from '../lib/appAgent'
import { addDays, todayKey } from '../lib/date'
import { dayReport, rangeReport } from '../lib/insights'
import { Button } from '../components/Button'
import { Chat } from '../components/Chat'
import { AiSettings } from '../components/AiSettings'
import { PageTitle } from '../components/PageTitle'
import { QuickActions } from '../components/QuickActions'
import { Sheet } from '../components/Sheet'
import { Icon } from '../components/ui'
import s from './Ask.module.css'

/**
 * The Ask AI page (`/ask`): an open chat about the diary that can also change it. The model uses tools
 * (src/lib/tools.ts) to look up just the days it needs and to edit the diary; the free provider can't call tools, so it
 * gets today's report and a 90-day summary with every question instead. Nothing is kept once the page is left. The gear
 * opens the provider and API key fields (the same as Settings).
 */
export default function Ask({ goSettings }: { goSettings: () => void }) {
  const { t, lang } = useT()
  const [config, setConfig] = useState(false)
  return (
    <div className={`page ${s.page}`}>
      <div className="row">
        <PageTitle>{t('askPanelTitle')}</PageTitle>
        <QuickActions>
          <Button className="icon-btn" aria-label={t('askKey')} onPress={() => setConfig(true)}>
            <Icon name="gear" />
          </Button>
        </QuickActions>
      </div>
      <Chat
        data={() => {
          const d = useStore.getState()
          const today = todayKey()
          return { today: dayReport(d, today), last90Days: rangeReport(d, addDays(today, -89), today) }
        }}
        agent={{ system: () => agentSystemPrompt(lang, todayKey()), ...appAgent }}
      />
      <Sheet open={config} onClose={() => setConfig(false)} title={t('askKey')}>
        <div className="form">
          <AiSettings />
          <Button
            className="btn soft"
            onPress={() => {
              setConfig(false)
              goSettings()
            }}
          >
            {t('askOpenSettings')}
          </Button>
        </div>
      </Sheet>
    </div>
  )
}
