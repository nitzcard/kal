import { useState } from 'react'
import { Link } from 'react-aria-components'
import { useStore } from '../store'
import { useT } from '../lib/i18n'
import { formatDateTime } from '../lib/date'
import { toast } from '../lib/toast'
import { useInstall } from '../lib/install'
import { Button } from '../components/Button'
import { PageTitle } from '../components/PageTitle'
import { QuickActions } from '../components/QuickActions'
import { Segmented } from '../components/Segmented'
import { McpConnect } from '../components/McpConnect'
import { AiSettings } from '../components/AiSettings'
import { ProfileForm } from './settings/ProfileForm'
import { DataSection } from './settings/DataSection'
import { Feedback } from './settings/Feedback'

export default function SettingsPage() {
  const { t } = useT()
  const { installed, install } = useInstall()
  const settings = useStore((s) => s.settings)
  const setSettings = useStore((s) => s.setSettings)
  const user = useStore((s) => s.user)
  const signOut = useStore((s) => s.signOut)
  /** Bumped when an import or erase replaces the profile, so the form starts again from the stored one. */
  const [profileKey, setProfileKey] = useState(0)

  return (
    <div className="page">
      <div className="row">
        <PageTitle>{t('settingsTitle')}</PageTitle>
        <QuickActions />
      </div>

      <ProfileForm key={profileKey} />

      <section className="card form">
        <h2 className="sr-only">{t('appearance')}</h2>
        <div className="grid2">
          <Segmented
            label={t('language')}
            showLabel
            value={settings.lang}
            onChange={(lang) => setSettings({ lang })}
            options={[
              { value: 'he', label: 'עברית' },
              { value: 'en', label: 'English' },
            ]}
          />
          <Segmented
            label={t('theme')}
            showLabel
            value={settings.theme}
            onChange={(theme) => setSettings({ theme })}
            options={[
              { value: 'system', label: t('themeSystem') },
              { value: 'light', label: t('themeLight') },
              { value: 'dark', label: t('themeDark') },
            ]}
          />
        </div>
      </section>

      <section className="card form">
        <h2>{t('ai')}</h2>
        <AiSettings />
      </section>

      {user && <McpConnect />}

      <DataSection onReplaced={() => setProfileKey((k) => k + 1)} />

      {!installed && (
        <section className="card form">
          <Button
            className="btn primary"
            onPress={() =>
              void install().then((r) => {
                if (r === 'manual') toast(t('installManual'))
              })
            }
          >
            {t('installApp')}
          </Button>
        </section>
      )}

      <Feedback />

      {user && (
        <section className="card form">
          <h2>{t('account')}</h2>
          <div className="row wrap">
            <p className="muted small" dir="auto">
              {t('signedInAs', { name: user })}
            </p>
            <Button className="btn soft small" onPress={() => void signOut()}>
              {t('signOut')}
            </Button>
          </div>
        </section>
      )}

      <p className="muted small num">
        {t('versionFrom', { d: formatDateTime(__BUILT_AT__, settings.lang) })} ·{' '}
        <Link href="/docs">{t('docsTitle')}</Link>
      </p>
    </div>
  )
}
