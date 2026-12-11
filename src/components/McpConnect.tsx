import { useEffect, useState } from 'react'
import { z } from 'zod/mini'
import { useT } from '../lib/i18n'
import { api } from '../lib/api'
import { formatDateTime } from '../lib/date'
import { toast } from '../lib/toast'
import { Button } from './Button'
import { Switch } from './Switch'
import s from './McpConnect.module.css'

const statusSchema = z.object({ createdAt: z.nullable(z.number()), write: z.boolean() })
const createdSchema = z.object({ token: z.string(), createdAt: z.number() })

/**
 * Settings → MCP server: makes the MCP address (read-only, or also able to log food and weight if allowed here) (`/mcp/<token>`, worker/mcp.ts). The address is
 * shown once, right after it is made, with the steps to add it to Claude (web/desktop, and the Claude Code command), each
 * shown in full with a copy button; the server keeps only a hash of it.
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
      toast(t('mcpCopied'))
    } catch {
      toast(t('mcpFailed'))
    }
  }

  return (
    <section className="card form">
      <h2>{t('mcpTitle')}</h2>
      <p className="muted small">{t('mcpBody')}</p>
      {address ? (
        <>
          {/* The menu names are Claude's own, in English: isolated so they read left to right in Hebrew too. */}
          <p className="small">
            {t('mcpWeb')} <bdi dir="ltr">Settings → Connectors → Add custom connector</bdi>. {t('mcpWebPaste')}
          </p>
          <CopyLine text={address} label={t('mcpCopy')} copy={copy} />
          <p className="small">{t('mcpCode')}</p>
          <CopyLine text={`claude mcp add --transport http kal ${address}`} label={t('mcpCopyCode')} copy={copy} />
          <p className="muted small">{t('mcpShownOnce')}</p>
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
        <Button className="btn soft" isDisabled={busy} onPress={() => void create()}>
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

/** Text to paste somewhere else, shown in full, with its copy button beside it. */
function CopyLine({ text, label, copy }: { text: string; label: string; copy: (text: string) => Promise<void> }) {
  const { t } = useT()
  return (
    <div className={s.line}>
      <code className={s.address} dir="ltr">
        {text}
      </code>
      <Button className="btn soft small" aria-label={label} onPress={() => void copy(text)}>
        {t('mcpCopyShort')}
      </Button>
    </div>
  )
}
