import { useRef, useState, type TouchEvent } from 'react'

/** How far (px) a finger must travel sideways to change the day. */
export const SWIPE_MIN = 60
/** Touches this close to the screen edge belong to the browser's own back/forward swipe. */
const EDGE = 24

/**
 * Horizontal swipe on the day body steps one day, like flipping a page. While the finger drags, `dragX` follows it, so
 * the body can move and an arrow badge can show where it leads. Content follows the finger: swipe left goes forward in
 * LTR, right in RTL.
 */
export function useDaySwipe(rtl: boolean, onStep: (forward: boolean) => void) {
  const swipeStart = useRef<{ x: number; y: number } | null>(null)
  const [dragX, setDragX] = useState(0)
  const swipeForward = (dx: number) => dx < 0 !== rtl

  const endSwipe = () => {
    swipeStart.current = null
    setDragX(0)
  }
  const onTouchStart = (e: TouchEvent) => {
    const touch = e.touches[0]
    const edge = touch && (touch.clientX < EDGE || touch.clientX > window.innerWidth - EDGE)
    // A drag inside a text field selects text or moves the caret; it never changes the day.
    const typing = e.target instanceof Element && e.target.closest('textarea, input') !== null
    swipeStart.current = touch && !edge && !typing ? { x: touch.clientX, y: touch.clientY } : null
  }
  const onTouchMove = (e: TouchEvent) => {
    const start = swipeStart.current
    const touch = e.touches[0]
    if (!start || !touch) return
    const dx = touch.clientX - start.x
    const horizontal = Math.abs(dx) > 12 && Math.abs(dx) >= Math.abs(touch.clientY - start.y) * 1.5
    setDragX(horizontal ? dx : 0)
  }
  const onTouchEnd = (e: TouchEvent) => {
    const start = swipeStart.current
    endSwipe()
    const end = e.changedTouches[0]
    if (!start || !end) return
    const dx = end.clientX - start.x
    const dy = end.clientY - start.y
    // Ignore short or mostly-vertical gestures so normal scrolling never changes the day.
    if (Math.abs(dx) < SWIPE_MIN || Math.abs(dx) < Math.abs(dy) * 1.5) return
    onStep(swipeForward(dx))
  }

  return {
    dragX,
    swipeForward,
    handlers: { onTouchStart, onTouchMove, onTouchEnd, onTouchCancel: endSwipe },
  }
}
