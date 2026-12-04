import { pageTitleRef } from '../lib/screenFocus'

/** The page's <h1>. `hidden`: for screen readers only, where the screen already shows what it is. */
export function PageTitle({ children, hidden = false }: { children: string; hidden?: boolean }) {
  return (
    <h1 id="page-title" ref={pageTitleRef} tabIndex={-1} className={hidden ? 'sr-only' : 'page-title'}>
      {children}
    </h1>
  )
}
