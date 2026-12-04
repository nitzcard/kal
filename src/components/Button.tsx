import { Button as AriaButton, type ButtonProps as AriaButtonProps } from 'react-aria-components'

import { ripple } from './ripple'

export type ButtonProps = Omit<AriaButtonProps, 'className'> & { className?: string }

/**
 * The app's button: React Aria's, so every one presses the same on touch, mouse and keyboard. While held it carries
 * `data-pressed` (and `data-hovered` under a mouse), which index.css paints once for every control.
 * Use `onPress` and `isDisabled`.
 */
export function Button({ type = 'button', onPressStart, ...props }: ButtonProps) {
  return (
    <AriaButton
      type={type}
      onPressStart={(e) => {
        ripple(e)
        onPressStart?.(e)
      }}
      {...props}
    />
  )
}
