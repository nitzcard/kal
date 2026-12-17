/**
 * A long press (or right click) on the app opens no browser menu ("open in new tab", "save image", "copy link"):
 * a native app has none. Text fields, reading text (.selectable) and links that leave the app keep theirs.
 */
export function blockAppMenus(doc: Document = document) {
  doc.addEventListener('contextmenu', (e) => {
    if (keepsMenu(e.target)) return
    e.preventDefault()
  })
}

export function keepsMenu(target: EventTarget | null): boolean {
  const el = target instanceof Element ? target : null
  if (!el) return false
  if (el.closest('input, textarea, [contenteditable="true"], a[target="_blank"]')) return true
  return el.closest('.selectable') !== null && el.closest('button, [role="button"]') === null
}
