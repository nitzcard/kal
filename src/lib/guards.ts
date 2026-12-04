/** Narrow untrusted values (JSON, storage, DOM strings) without type assertions. */

export const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

/** `v` as one of `options`, or undefined when it isn't one of them. */
export const oneOf = <T extends string>(options: readonly T[], v: unknown): T | undefined =>
  options.find((o) => o === v)

/** The largest package taken to be eaten in one go; bigger ones (a litre of milk, a bag of rice) are not a default. */
export const MAX_PACKAGE_G = 500
