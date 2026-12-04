// oxlint-disable-next-line unicorn/require-module-specifiers -- makes this a module, so `declare module` augments React
export {}

// Allow CSS custom properties in `style` props without casting.
declare module 'react' {
  interface CSSProperties {
    [property: `--${string}`]: string | number | undefined
  }
}
