import type { Key, Selection } from 'react-aria-components'

/** First key of a single selection, or undefined when the user cleared it. */
export const firstKey = (keys: Selection): Key | undefined => (keys === 'all' ? undefined : keys.values().next().value)
