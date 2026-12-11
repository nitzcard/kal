import { AiError, type AiErrorCode } from './ai/core'
import type { DictKey } from './i18n'

const ERROR_KEYS: Partial<Record<AiErrorCode, DictKey>> = {
  key: 'errorKey',
  nokey: 'aiNoKey',
  rate: 'errorRate',
  freeRate: 'errorFreeRate',
  refusal: 'errorRefusal',
  parse: 'errorParse',
  timeout: 'errorTimeout',
  network: 'errorNetwork',
  image: 'errorImage',
}

/** The message to show for a failed AI call. */
export function aiErrorMessage(e: unknown, t: (key: DictKey, params?: Record<string, string | number>) => string) {
  const key = e instanceof AiError ? ERROR_KEYS[e.code] : undefined
  return key ? t(key) : t('errorGeneric', { msg: e instanceof Error ? e.message : String(e) })
}
