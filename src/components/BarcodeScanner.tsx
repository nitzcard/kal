import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { useT } from '../lib/i18n'
import { createDetector, scannedCode } from '../lib/barcode'
import { Sheet } from './Sheet'

const SCAN_EVERY_MS = 150

/** Full-height sheet with the back camera; calls onCode with the first food barcode it reads. */
export function BarcodeScanner({
  open,
  onClose,
  onCode,
}: {
  open: boolean
  onClose: () => void
  onCode: (code: string) => void
}) {
  const { t } = useT()
  return (
    <Sheet tall open={open} onClose={onClose} title={t('scan')}>
      <Viewfinder onCode={onCode} />
    </Sheet>
  )
}

function Viewfinder({ onCode }: { onCode: (code: string) => void }) {
  const { t } = useT()
  const video = useRef<HTMLVideoElement>(null)
  const [error, setError] = useState('')
  const found = useEffectEvent((code: string) => {
    navigator.vibrate?.(40)
    onCode(code)
  })
  const failed = useEffectEvent((e: unknown) => {
    const name = e instanceof DOMException ? e.name : ''
    setError(
      name === 'NotAllowedError' || name === 'SecurityError'
        ? t('scanDenied')
        : name === 'NotFoundError' || name === 'OverconstrainedError' || !navigator.mediaDevices
          ? t('scanNoCamera')
          : t('scanFailed'),
    )
  })

  useEffect(() => {
    let stopped = false
    let stream: MediaStream | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    const run = async () => {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      })
      const el = video.current
      if (stopped || !el) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      el.srcObject = stream
      await el.play()
      const detector = await createDetector()
      const tick = async () => {
        if (stopped) return
        if (el.readyState >= 2) {
          const code = scannedCode(await detector.detect(el).catch(() => []))
          if (code && !stopped) {
            stopped = true
            found(code)
            return
          }
        }
        timer = setTimeout(() => void tick(), SCAN_EVERY_MS)
      }
      await tick()
    }
    run().catch((e: unknown) => !stopped && failed(e))
    return () => {
      stopped = true
      clearTimeout(timer)
      stream?.getTracks().forEach((track) => track.stop())
    }
  }, [])

  return (
    <div className="scanner">
      {error ? (
        <p className="muted small" role="alert">
          {error}
        </p>
      ) : (
        <div className="scanner-view">
          <video ref={video} muted playsInline aria-label={t('scanCamera')} />
          <div className="scanner-frame" aria-hidden="true" />
        </div>
      )}
    </div>
  )
}
