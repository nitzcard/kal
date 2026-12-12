/**
 * Marks the page with `data-keyboard` on <html> while a phone's on-screen keyboard is open, so CSS can move the
 * floating nav and the add button out of its way (src/index.css). A focused text field alone isn't enough (sign-in
 * focuses one on load with no keyboard up), so it also needs the visible area to have shrunk well below the tallest
 * it has been at this width: the keyboard shrinks it on Android (with interactive-widget=resizes-content) and iOS.
 *
 * It closes only once the visible area grows back, not when the text field loses focus. A tap on a search result moves
 * focus off the field before the tap's click arrives; dropping the mark then would bring back the meal chips and Finish
 * under the finger, so the click would land on something else and the tap would do nothing. The real keyboard closes
 * a moment later, and so does the mark.
 *
 * While it is open, `--vvh` and `--vv-top` on <html> give the height of the area above the keyboard and where it starts
 * on the page, so the page can fill exactly that area. Android already shrinks the page; iOS keeps it full height under
 * the keyboard and pans it, so without these the bottom of the page would sit behind the keyboard.
 */
const TEXT_INPUT =
  'input:not([type=checkbox], [type=radio], [type=range], [type=file], [type=button]), textarea, [contenteditable]'

/** The visible area is at most this share of its full height while a keyboard is open. */
const SHRUNK = 0.8

/** Opens with a focused text field and a much shorter screen; once open, stays open until the screen grows back. */
export function isKeyboardOpen(height: number, fullHeight: number, typing: boolean, wasOpen = false) {
  return (typing || wasOpen) && height < fullHeight * SHRUNK
}

export function watchKeyboard(win: Window = window) {
  if (!win.matchMedia('(pointer: coarse)').matches) return () => {}
  const doc = win.document
  let width = 0
  let full = 0
  let open = false
  const update = () => {
    const height = win.visualViewport?.height ?? win.innerHeight
    if (win.innerWidth !== width) {
      // A turned phone starts over; the keyboard doesn't change the width.
      width = win.innerWidth
      full = 0
      open = false
    }
    full = Math.max(full, height)
    const typing = doc.activeElement?.matches(TEXT_INPUT) ?? false
    open = isKeyboardOpen(height, full, typing, open)
    const root = doc.documentElement
    root.toggleAttribute('data-keyboard', open)
    if (open) {
      root.style.setProperty('--vvh', `${height}px`)
      root.style.setProperty('--vv-top', `${win.visualViewport?.pageTop ?? 0}px`)
    } else {
      root.style.removeProperty('--vvh')
      root.style.removeProperty('--vv-top')
    }
  }
  update()
  win.visualViewport?.addEventListener('resize', update)
  win.visualViewport?.addEventListener('scroll', update)
  win.addEventListener('resize', update)
  doc.addEventListener('focusin', update)
  doc.addEventListener('focusout', update)
  return () => {
    win.visualViewport?.removeEventListener('resize', update)
    win.visualViewport?.removeEventListener('scroll', update)
    win.removeEventListener('resize', update)
    doc.removeEventListener('focusin', update)
    doc.removeEventListener('focusout', update)
  }
}
