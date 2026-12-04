import { Button as AriaButton, type ButtonProps as AriaButtonProps } from 'react-aria-components'

export type ButtonProps = Omit<AriaButtonProps, 'className'> & { className?: string }

/**
 * The app's button: React Aria's, so every one presses the same on touch, mouse and keyboard. While held it carries
 * `data-pressed` (and `data-hovered` under a mouse), which index.css paints once for every control.
 * Use `onPress` and `isDisabled`.
 */
export function Button({ type = 'button', ...props }: ButtonProps) {
  return <AriaButton type={type} {...props} />
}
