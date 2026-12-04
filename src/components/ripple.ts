import type { PressEvent } from 'react-aria-components'

/**
 * Material-style ripple for a press, from React Aria's own press event (so touch, mouse and keyboard agree).
 * Pass it as `onPressStart`; index.css styles `.ripple` and clips it to the control.
 */
export function ripple(e: PressEvent) {
  if (typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const el = e.target
  const box = el.getBoundingClientRect()
  const x = e.pointerType === 'keyboard' || e.pointerType === 'virtual' ? box.width / 2 : e.x
  const y = e.pointerType === 'keyboard' || e.pointerType === 'virtual' ? box.height / 2 : e.y
  const dot = document.createElement('span')
  dot.className = 'ripple'
  dot.setAttribute('aria-hidden', 'true')
  dot.style.cssText = `left:${x}px;top:${y}px;width:${Math.hypot(box.width, box.height) * 2}px;height:${Math.hypot(box.width, box.height) * 2}px`
  dot.addEventListener('animationend', () => dot.remove())
  el.append(dot)
}
