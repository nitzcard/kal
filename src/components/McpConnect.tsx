import { useEffect, useState } from 'react'
import { z } from 'zod/mini'
import { useT } from '../lib/i18n'
import { api } from '../lib/api'
import { formatDateTime } from '../lib/date'
import { claudeCodeCommand } from '../lib/mcpSetup'
import { toast } from '../lib/toast'
import { Button } from './Button'
import { Switch } from './Switch'
import { Icon } from './ui'
import s from './McpConnect.module.css'

const statusSchema = z.object({ createdAt: z.nullable(z.number()), write: z.boolean() })
const createdSchema = z.object({ token: z.string(), createdAt: z.number() })

/**
 * Settings → MCP server: makes the MCP address (read-only, or also able to log food and weight if allowed here) (`/mcp/<token>`, worker/mcp.ts). The address is
 * shown once, right after it is made; the server keeps only a hash of it.
 */
export function McpConnect() {
  const { t, lang } = useT()
  const [createdAt, setCreatedAt] = useState<number | null>(null)
  const [address, setAddress] = useState('')
  const [write, setWrite] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api('GET', '/api/mcp-token')
      .then(async (res) => {
        const status = statusSchema.parse(await res.json())
        setCreatedAt(status.createdAt)
        setWrite(status.write)
      })
      .catch(() => {})
  }, [])

  const run = async (action: () => Promise<void>) => {
    setBusy(true)
    try {
      await action()
    } catch {
      toast(t('mcpFailed'))
    } finally {
      setBusy(false)
    }
  }
  const create = () =>
    run(async () => {
      const made = createdSchema.parse(await (await api('POST', '/api/mcp-token', { write })).json())
      setAddress(`${location.origin}/mcp/${made.token}`)
      setCreatedAt(made.createdAt)
    })
  const revoke = () =>
    run(async () => {
      await api('DELETE', '/api/mcp-token')
      setAddress('')
      setCreatedAt(null)
    })
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      toast(t('mcpFailed'))
      return false
    }
  }

  return (
    <section className="card form">
      <h2>{t('mcpTitle')}</h2>
      <p className="muted small">{t('mcpBody')}</p>
      {address ? (
        <>
          <p className="muted small">{t('mcpShownOnce')}</p>
          <p className="small">{t('mcpForWeb')}</p>
          <CopyField text={address} label={t('mcpCopy')} onCopy={copy} />
          <p className="small">{t('mcpForCode')}</p>
          <CopyField text={claudeCodeCommand(address)} label={t('mcpCopyCode')} onCopy={copy} />
        </>
      ) : (
        createdAt !== null && (
          <p className="muted small">
            {t('mcpActive', { d: formatDateTime(new Date(createdAt).toISOString(), lang) })}
          </p>
        )
      )}
      <Switch checked={write} onChange={setWrite} disabled={busy}>
        {t('mcpWrite')}
      </Switch>
      <div className={s.hint} aria-live="polite">
        <p className="muted small" hidden={!write}>
          {t('mcpWriteOn')}
        </p>
        <p className="muted small" hidden={write}>
          {t('mcpWriteOff')}
        </p>
      </div>
      <div className="row wrap">
        <Button className="btn primary" isDisabled={busy} onPress={() => void create()}>
          {createdAt === null ? t('mcpCreate') : t('mcpNew')}
        </Button>
        {createdAt !== null && (
          <Button className="btn danger-ghost" isDisabled={busy} onPress={() => void revoke()}>
            {t('mcpRevoke')}
          </Button>
        )}
      </div>
    </section>
  )
}

/** Text to copy, with the copy button inside the box; the icon turns to a check for a moment once copied. */
function CopyField({
  text,
  label,
  onCopy,
}: {
  text: string
  label: string
  onCopy: (text: string) => Promise<boolean>
}) {
  const { t } = useT()
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    const id = copied ? setTimeout(() => setCopied(false), 1500) : undefined
    return () => clearTimeout(id)
  }, [copied])
  return (
    <div className={s.field} dir="ltr">
      <code className={s.address}>{text}</code>
      <Button
        className="icon-btn small"
        aria-label={copied ? t('mcpCopied') : label}
        onPress={() => void onCopy(text).then(setCopied)}
      >
        <Icon name={copied ? 'check' : 'copy'} size={18} />
      </Button>
    </div>
  )
}
