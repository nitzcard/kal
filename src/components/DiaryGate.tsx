import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useStore } from '../store'
import { useT } from '../lib/i18n'
import { toast } from '../lib/toast'
import { register, signIn, type RegisterResult, type SignInResult } from '../lib/api'
import { Form } from 'react-aria-components'
import { TextField } from './Field'
import { Button } from './Button'
import { PageTitle } from './PageTitle'
import { LangSwitch } from './LangSwitch'
import { Sheet } from './Sheet'

/**
 * Shows its children once the diary has loaded from the server, and a loading, sign-in or retry screen until then.
 * With `openSignedOut`, a signed-out visitor sees the children instead of the sign-in form (the public research tab).
 * Reloads the diary whenever the app comes back to the foreground or online, so edits from another device show up.
 */
export function DiaryGate({ children, openSignedOut = false }: { children: ReactNode; openSignedOut?: boolean }) {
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

  if (status === 'ready' || (status === 'signedOut' && openSignedOut)) return children
  if (status === 'loading') {
    return (
      <div className="loader-screen" aria-busy="true">
        <PageTitle hidden>{t('appName')}</PageTitle>
        <span className="loader" role="status" aria-label={t('loadingDiary')} />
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

const errorText = {
  invalid: 'signInInvalid',
  locked: 'signInLocked',
  taken: 'registerTaken',
  badInput: 'registerInvalid',
  unreachable: 'unreachableBody',
  error: 'loadErrorBody',
} as const

/**
 * Sign in on the page itself; creating an account slides up as a sheet over it, so the two (same fields) can't be
 * taken for each other. What was typed carries over between them.
 */
function SignIn() {
  const { t } = useT()
  const load = useStore((s) => s.load)
  const [creating, setCreating] = useState(false)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<keyof typeof errorText | null>(null)

  const show = (create: boolean) => {
    setCreating(create)
    setError(null)
  }

  const submit = async () => {
    setBusy(true)
    setError(null)
    const r: SignInResult | RegisterResult = creating
      ? await register(username, password)
      : await signIn(username, password)
    if (r === 'ok') {
      await load()
    } else {
      setError(creating && r === 'invalid' ? 'badInput' : r)
      setBusy(false)
    }
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (!busy) void submit()
  }

  const fields = (create: boolean) => (
    <>
      <TextField
        label={t('username')}
        type="username"
        autoComplete="username"
        value={username}
        onChange={setUsername}
        isRequired
        // Not in the sheet: React Aria would keep it invisible until the keyboard is up (0.6 s if it never comes).
        autoFocus={!create}
      />
      <TextField
        label={t('password')}
        type="password"
        autoComplete={create ? 'new-password' : 'current-password'}
        value={password}
        onChange={setPassword}
        isRequired
      />
      {error && create === creating && (
        <p className="muted" role="alert">
          {t(errorText[error])}
        </p>
      )}
      <Button className="btn primary block" type="submit" isDisabled={busy || !username || !password}>
        {t(create ? 'register' : 'signIn')}
      </Button>
    </>
  )

  return (
    <div className="page">
      <Form className="card form" onSubmit={onSubmit}>
        <div className="sign-in-head">
          <h1 className="card-title">{t('signInTitle')}</h1>
          <LangSwitch />
        </div>
        <p className="muted">{t('signInBody')}</p>
        {fields(false)}
        <Button className="btn soft small block" onPress={() => show(true)}>
          {t('register')}
        </Button>
      </Form>
      <Sheet open={creating} onClose={() => show(false)} title={t('registerTitle')}>
        <Form className="form" onSubmit={onSubmit}>
          <p className="muted">{t('registerBody')}</p>
          {fields(true)}
        </Form>
      </Sheet>
    </div>
  )
}
