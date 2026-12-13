import { useState } from 'react'
import { FileTrigger } from 'react-aria-components'
import { useStore } from '../../store'
import { BACKUP_APP, BACKUP_VERSION, parseBackup } from '../../schema'
import { useT } from '../../lib/i18n'
import { todayKey } from '../../lib/date'
import { toast } from '../../lib/toast'
import { Button } from '../../components/Button'
import { ConfirmDialog, type Question } from '../../components/ConfirmDialog'

/** Downloads everything as a JSON backup that Import reads back. */
function exportData() {
  const s = useStore.getState()
  const backup = {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    entries: s.entries,
    weights: s.weights,
    profile: s.profile,
    foods: s.foods,
    notes: s.notes,
  }
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `calorie-diary-${todayKey()}.json`
  a.click()
  // Revoking synchronously can cancel the download in some browsers (Safari).
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000)
}

/** Export, import and erase. `onReplaced` runs once an import or erase has replaced the profile. */
export function DataSection({ onReplaced }: { onReplaced: () => void }) {
  const { t } = useT()
  const entries = useStore((s) => s.entries)
  const weights = useStore((s) => s.weights)
  const importData = useStore((s) => s.importData)
  const resetData = useStore((s) => s.resetData)
  const [question, setQuestion] = useState<Question | null>(null)

  const onImport = async (file: File) => {
    try {
      const d = parseBackup(JSON.parse(await file.text()))
      setQuestion({
        title: t('import'),
        message: t('importConfirm', {
          e: t('countEntries', { n: d.entries.length }),
          w: t('countWeighIns', { n: d.weights.length }),
        }),
        action: t('importAction'),
        run: () => {
          importData(d)
          onReplaced()
          toast(d.dropped ? t('importPartial', { n: d.dropped }) : t('importDone'))
        },
      })
    } catch {
      toast(t('importFailed'))
    }
  }

  return (
    <>
      <section className="card form">
        <h2>{t('data')}</h2>
        <p className="muted small">
          {entries.length} {t('entries')} · {weights.length} {t('weightTitle').toLowerCase()}
        </p>
        <div className="row wrap">
          <Button className="btn primary" onPress={exportData}>
            {t('export')}
          </Button>
          <FileTrigger
            acceptedFileTypes={['application/json', '.json']}
            onSelect={(files) => {
              const file = files?.[0]
              if (file) void onImport(file)
            }}
          >
            <Button className="btn primary">{t('import')}</Button>
          </FileTrigger>
          <Button
            className="btn danger-ghost"
            onPress={() =>
              setQuestion({
                title: t('reset'),
                message: t('resetConfirm'),
                action: t('reset'),
                run: () => {
                  resetData()
                  onReplaced()
                },
              })
            }
          >
            {t('reset')}
          </Button>
        </div>
      </section>
      <ConfirmDialog question={question} onClose={() => setQuestion(null)} />
    </>
  )
}
