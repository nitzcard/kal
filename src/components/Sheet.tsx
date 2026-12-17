import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { Dialog, Heading, Modal, ModalOverlay } from 'react-aria-components'
import { useT } from '../lib/i18n'
import { toastQueue } from '../lib/toast'
import { useBackClose } from '../lib/backClose'
import { Button } from './Button'
import { Icon } from './ui'
import s from './Sheet.module.css'

/**
 * Bottom sheet (centered dialog on wide screens). React Aria moves focus in on
 * open, traps Tab, restores focus on close, hides the page behind it from
 * assistive tech, locks scroll, and closes on Escape, a backdrop tap, a swipe down or the phone's Back.
 */
export function Sheet({
  open,
  onClose,
  title,
  tall = false,
  children,
}: {
  open: boolean
  onClose: () => void
  title: string
  /** Fill most of a phone's height, so the sheet keeps its size as its content changes. */
  tall?: boolean
  children: ReactNode
}) {
  const { t } = useT()
  const [dy, setDy] = useState(0)
  const [dragging, setDragging] = useState(false)
  const start = useRef<{ y: number; time: number } | null>(null)
  useBackClose(open, onClose)
  // Opening a sheet moves on from what the page last said: its toast (e.g. Undo for a deleted food) goes.
  useEffect(() => {
    if (open) toastQueue.clear()
  }, [open])
  const down = (e: PointerEvent) => {
    if (e.target instanceof Element && e.target.closest('button')) return
    start.current = { y: e.clientY, time: e.timeStamp }
    setDragging(true)
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const move = (e: PointerEvent) => {
    if (start.current) setDy(Math.max(0, e.clientY - start.current.y))
  }
  const up = (e: PointerEvent) => {
    const s0 = start.current
    start.current = null
    setDragging(false)
    if (!s0) return
    const dist = e.clientY - s0.y
    const fast = dist / Math.max(1, e.timeStamp - s0.time) > 0.5
    setDy(0)
    if (dist > 100 || (fast && dist > 30)) onClose()
  }
  return (
    <ModalOverlay isOpen={open} onOpenChange={(o) => !o && onClose()} isDismissable className={s.backdrop}>
      <Modal
        className={tall ? `${s.sheet} ${s.tall}` : s.sheet}
        style={{ transform: dy ? `translateY(${dy}px)` : undefined, transition: dragging ? 'none' : undefined }}
      >
        <Dialog className={s.dialog}>
          <div className={s.drag} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
            <div className={s.handle} aria-hidden="true" />
            <header className={s.head}>
              <Heading slot="title" className={s.title}>
                {title}
              </Heading>
              <Button slot="close" className="icon-btn" aria-label={t('close')}>
                <Icon name="close" />
              </Button>
            </header>
          </div>
          <div className={s.body}>{children}</div>
        </Dialog>
      </Modal>
    </ModalOverlay>
  )
}
