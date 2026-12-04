import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useStore } from '../store'
import { useT } from '../lib/i18n'
import { toast } from '../lib/toast'
import { signIn, type SignInResult } from '../lib/api'
import { Form } from 'react-aria-components'
import { TextField } from './Field'
import { Button } from './Button'
import { PageTitle } from './PageTitle'

/**
 * Shows its children once the diary has loaded from the server, and a loading, sign-in or retry screen until then.
 * Reloads the diary whenever the app comes back to the foreground or online, so edits from another device show up.
 */
export function DiaryGate({ children }: { children: ReactNode }) {
  const { t } = useT()
  const status = useStore((s) => s.status)
  const saveErrors = useStore((s) => s.saveErrors)
  const load = useStore((s) => s.load)

  useEffect(() => {
    void load()
    const refresh = () => {
      if (document.visibilityState === 'visible' && useStore.getState().status !== 'signedOut') void load()
    }
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('online', refresh)
    return () => {
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('online', refresh)
    }
  }, [load])

  const seenErrors = useRef(saveErrors)
  useEffect(() => {
    if (saveErrors > seenErrors.current) toast(t('saveFailed'))
    seenErrors.current = saveErrors
  }, [saveErrors, t])

  if (status === 'ready') return children
  if (status === 'loading') {
    return (
      <div className="page" aria-busy="true">
        <PageTitle hidden>{t('appName')}</PageTitle>
        <p className="muted" role="status">
          {t('loadingDiary')}
        </p>
      </div>
    )
  }
  if (status === 'signedOut') return <SignIn />
  const unreachable = status === 'unreachable'
  return (
    <div className="page" role="alert">
      <section className="card form">
        <h1 className="card-title">{t(unreachable ? 'unreachableTitle' : 'loadErrorTitle')}</h1>
        <p className="muted">{t(unreachable ? 'unreachableBody' : 'loadErrorBody')}</p>
        <div className="row-end">
          <Button className="btn primary" onPress={() => void load()}>
            {t('retry')}
          </Button>
        </div>
      </section>
    </div>
  )
}

const signInErrors = {
  invalid: 'signInInvalid',
  locked: 'signInLocked',
  unreachable: 'unreachableBody',
  error: 'loadErrorBody',
} as const

function SignIn() {
  const { t } = useT()
  const load = useStore((s) => s.load)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<Exclude<SignInResult, 'ok'> | null>(null)

  const submit = async () => {
    setBusy(true)
    setError(null)
    const r = await signIn(username, password)
    if (r === 'ok') {
      await load()
    } else {
      setError(r)
      setBusy(false)
    }
  }

  return (
    <div className="page">
      <Form
        className="card form"
        onSubmit={(e) => {
          e.preventDefault()
          if (!busy) void submit()
        }}
      >
        <h1 className="card-title">{t('signInTitle')}</h1>
        <p className="muted">{t('signInBody')}</p>
        <TextField
          label={t('username')}
          type="username"
          autoComplete="username"
          value={username}
          onChange={setUsername}
          isRequired
          autoFocus
        />
        <TextField
          label={t('password')}
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={setPassword}
          isRequired
        />
        {error && (
          <p className="muted" role="alert">
            {t(signInErrors[error])}
          </p>
        )}
        <div className="row-end">
          <Button className="btn primary" type="submit" isDisabled={busy || !username || !password}>
            {t('signIn')}
          </Button>
        </div>
      </Form>
    </div>
  )
}
