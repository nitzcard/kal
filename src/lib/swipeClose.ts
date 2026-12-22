import { useCallback, useEffect, useRef } from 'react'

/** A finger must travel this far (px) before it counts as a drag and not a tap. */
const SLOP = 6
/** Letting go this far down (px) closes; a quick flick needs only `FLICK`. */
const FAR = 100
const FLICK = 50
/** px per ms. */
const FAST = 0.5

/** True when something between `from` and `root` is scrolled down: a pull down then scrolls it back up. */
function scrolledDown(from: Element, root: Element) {
  for (let el: Element | null = from; el; el = el === root ? null : el.parentElement) {
    if (el.scrollTop > 0) return true
  }
  return false
}

/** Held this long (ms) before moving, a finger in a text field moves the caret or selects. */
const HOLD = 400

/** True when the finger is moving the caret or a text selection, not swiping across the field. */
const editingText = (target: Element, held: number) =>
  (held > HOLD && target.closest('input, textarea') !== null) || getSelection()?.isCollapsed === false

/**
 * Closes a bottom sheet by swiping it down from anywhere on it: its header, an empty spot, text, a button. A list
 * scrolls first, and only a pull down from its top moves the sheet. Sideways swipes stay with what is under them.
 * With a mouse, only `[data-drag]` (the header) drags. Returns the ref for the sheet's outer element.
 *
 * The listeners are native because React's can't stop a scroll (passive), and would also hear a sheet opened from
 * this one.
 */
export function useSwipeClose(onClose: () => void) {
  const closeRef = useRef(onClose)
  useEffect(() => {
    closeRef.current = onClose
  })
  return useCallback((sheet: HTMLElement | null) => {
    if (!sheet) return () => {}
    let start: { x: number; y: number; time: number; target: Element } | null = null
    let dragging = false
    let pointerId = 0

    const begin = (target: EventTarget | null, x: number, y: number, time: number) => {
      start = target instanceof Element ? { x, y, time, target } : null
    }
    const follow = (y: number) => {
      if (start) sheet.style.translate = `0 ${Math.max(0, y - start.y)}px`
    }
    const release = (y: number, time: number) => {
      const from = start
      const moved = dragging
      start = null
      dragging = false
      sheet.style.translate = ''
      if (!from || !moved) return
      const dist = y - from.y
      const fast = dist / Math.max(1, time - from.time) > FAST
      if (dist > FAR || (fast && dist > FLICK)) closeRef.current()
    }
    const cancel = () => {
      start = null
      dragging = false
      sheet.style.translate = ''
    }

    const touchStart = (e: TouchEvent) => {
      const touch = e.touches[0]
      cancel()
      if (touch && e.touches.length === 1) begin(e.target, touch.clientX, touch.clientY, e.timeStamp)
    }
    const touchMove = (e: TouchEvent) => {
      const touch = e.touches[0]
      if (!start || !touch) return
      if (!dragging) {
        const dx = touch.clientX - start.x
        const dy = touch.clientY - start.y
        if (Math.hypot(dx, dy) < SLOP) return
        if (
          dy <= Math.abs(dx) ||
          !e.cancelable ||
          editingText(start.target, e.timeStamp - start.time) ||
          scrolledDown(start.target, sheet)
        ) {
          start = null
          return
        }
        dragging = true
        // The button under the finger moves along with it: without this, letting go would press it.
        start.target.dispatchEvent(
          new PointerEvent('pointercancel', { pointerId, pointerType: 'touch', bubbles: true }),
        )
      }
      e.preventDefault()
      follow(touch.clientY)
    }
    const touchEnd = (e: TouchEvent) => {
      const touch = e.changedTouches[0]
      if (dragging) e.preventDefault() // no click after a drag
      if (touch) release(touch.clientY, e.timeStamp)
    }

    const pointerDown = (e: PointerEvent) => {
      pointerId = e.pointerId
      if (e.pointerType !== 'mouse' || e.button !== 0 || !(e.target instanceof Element)) return
      if (!e.target.closest('[data-drag]') || e.target.closest('button')) return
      begin(e.target, e.clientX, e.clientY, e.timeStamp)
      dragging = true
      sheet.setPointerCapture(e.pointerId)
    }
    const pointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && dragging) follow(e.clientY)
    }
    const pointerUp = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && dragging) release(e.clientY, e.timeStamp)
    }
    const pointerCancel = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') cancel()
    }

    const off = new AbortController()
    const { signal } = off
    sheet.addEventListener('touchstart', touchStart, { signal, passive: true })
    sheet.addEventListener('touchmove', touchMove, { signal, passive: false })
    sheet.addEventListener('touchend', touchEnd, { signal, passive: false })
    sheet.addEventListener('touchcancel', cancel, { signal })
    // Capture: a button may keep its pointerdown to itself.
    sheet.addEventListener('pointerdown', pointerDown, { signal, capture: true })
    sheet.addEventListener('pointermove', pointerMove, { signal })
    sheet.addEventListener('pointerup', pointerUp, { signal })
    sheet.addEventListener('pointercancel', pointerCancel, { signal })
    return () => off.abort()
  }, [])
}
