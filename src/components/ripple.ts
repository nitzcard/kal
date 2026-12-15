import type { PressEvent } from 'react-aria-components'

/**
 * Material-style ripple for a press, from React Aria's own press event (so touch, mouse and keyboard agree).
 * Pass it as `onPressStart`; index.css styles `.ripple`.
 *
 * The ripple is drawn in its own layer on top of the control (same box, same rounded corners), not inside it, so it
 * still plays when the press removes the control at once: a row's trash button, or a pencil that opens the next step.
 * The layer takes the control's own stacking level (its highest z-index ancestor), so a sheet or dialog that the press
 * opens covers the ripple, as it covers the control.
 */
export function ripple(e: PressEvent) {
  if (typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const el = e.target
  const box = el.getBoundingClientRect()
  const css = getComputedStyle(el)
  const atMiddle = e.pointerType === 'keyboard' || e.pointerType === 'virtual'
  const x = atMiddle ? box.width / 2 : e.x
  const y = atMiddle ? box.height / 2 : e.y
  const size = Math.hypot(box.width, box.height) * 2
  const layer = document.createElement('span')
  layer.className = 'ripple-layer'
  layer.setAttribute('aria-hidden', 'true')
  layer.style.cssText = `left:${box.left}px;top:${box.top}px;width:${box.width}px;height:${box.height}px;border-radius:${css.borderRadius};color:${css.color};z-index:${stackLevel(el)}`
  const dot = document.createElement('span')
  dot.className = 'ripple'
  dot.style.cssText = `left:${x}px;top:${y}px;width:${size}px;height:${size}px`
  dot.addEventListener('animationend', () => layer.remove())
  layer.append(dot)
  document.body.append(layer)
}

/** The highest z-index among the control and its ancestors: the layer the control is drawn in (0 on the page). */
export function stackLevel(el: Element) {
  let level = 0
  for (let node: Element | null = el; node && node !== document.body; node = node.parentElement) {
    const z = Number.parseInt(getComputedStyle(node).zIndex, 10)
    if (z > level) level = z
  }
  return level
}
