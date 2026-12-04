import type { ReactNode } from 'react'
import { Disclosure as AriaDisclosure, DisclosurePanel, Heading } from 'react-aria-components'
import { Button } from './Button'
import { Icon } from './ui'
import s from './Disclosure.module.css'

/** A "show more" section: a button that expands the content under it. */
export function Disclosure({ title, children }: { title: string; children: ReactNode }) {
  return (
    <AriaDisclosure className={s.root}>
      <Heading level={3} className={s.heading}>
        <Button slot="trigger" className={s.trigger}>
          <Icon name="next" size={16} />
          {title}
        </Button>
      </Heading>
      <DisclosurePanel className={s.panel}>{children}</DisclosurePanel>
    </AriaDisclosure>
  )
}
