// Focus handoff after switching pages: the new page's title takes focus, so keyboard and screen-reader users land on
// it. A lazy page that hasn't mounted yet takes it when it does.
let wanted = false

export function focusPageTitle() {
  const el = document.getElementById('page-title')
  if (el) el.focus({ preventScroll: true })
  else wanted = true
}

export function pageTitleRef(el: HTMLHeadingElement | null) {
  if (!el || !wanted) return
  wanted = false
  el.focus({ preventScroll: true })
}
