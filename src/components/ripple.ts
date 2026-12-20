import type { PressEvent } from 'react-aria-components'

const DURATION = 550
const GROW: Keyframe[] = [
  { transform: 'translate(-50%, -50%) scale(0)', opacity: 0.22 },
  { transform: 'translate(-50%, -50%) scale(1)', opacity: 0 },
]

/**
 * Material-style ripple for a press, from React Aria's own press event (so touch, mouse and keyboard agree).
 * Pass it as `onPressStart`; index.css styles `.ripple-layer` and `.ripple`.
 *
 * The ripple is drawn inside the control, under its content: index.css makes every control its own stacking context
 * and the layer sits at z-index -1, above the control's background but below its text, icons and inner circles. So it
 * scrolls with the control and never hides or tints what the control shows.
 *
 * A control inside an element marked `data-ripple-host` ripples across that element instead (a chip whose edit and
 * remove are two buttons still answers as one chip); the host must be positioned and isolated like a control.
 *
 * If the press removes the control at once (a row's trash, a pencil that opens the next step), the ripple finishes
 * where the control was, in a fixed layer at the control's own stacking level, so a sheet the press opens covers it.
 */
export function ripple(e: PressEvent) {
  if (typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  // A control inside a `data-ripple-host` (a chip made of two buttons) ripples across the whole host.
  const el = e.target.closest<HTMLElement>('[data-ripple-host]') ?? e.target
  if (typeof el.animate !== 'function') return
  let box = el.getBoundingClientRect()
  const from = e.target.getBoundingClientRect()
  const css = getComputedStyle(el)
  const atMiddle = e.pointerType === 'keyboard' || e.pointerType === 'virtual'
  const x = atMiddle ? box.width / 2 : e.x + from.left - box.left
  const y = atMiddle ? box.height / 2 : e.y + from.top - box.top
  const size = Math.hypot(box.width, box.height) * 2
  const level = stackLevel(el)
  const radius = css.borderRadius
  const layer = document.createElement('span')
  layer.className = 'ripple-layer'
  layer.setAttribute('aria-hidden', 'true')
  const dot = document.createElement('span')
  dot.className = 'ripple'
  dot.style.cssText = `left:${x - el.clientLeft}px;top:${y - el.clientTop}px;width:${size}px;height:${size}px;background:${css.color}`
  layer.append(dot)
  el.append(layer)

  const start = performance.now()
  const play = (at: number) => {
    const run = dot.animate(GROW, { duration: DURATION, easing: 'ease-out', fill: 'forwards' })
    run.currentTime = at
    run.onfinish = () => layer.remove()
  }
  play(0)
  // Watch the control while the ripple plays: once it is gone, finish the ripple where it was.
  const watch = () => {
    const at = performance.now() - start
    if (at >= DURATION) return
    if (el.isConnected) {
      box = el.getBoundingClientRect()
      requestAnimationFrame(watch)
      return
    }
    layer.classList.add('left-behind')
    layer.style.cssText = `left:${box.left}px;top:${box.top}px;width:${box.width}px;height:${box.height}px;border-radius:${radius};z-index:${level}`
    dot.style.left = `${x}px`
    dot.style.top = `${y}px`
    document.body.append(layer)
    play(at)
  }
  requestAnimationFrame(watch)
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
