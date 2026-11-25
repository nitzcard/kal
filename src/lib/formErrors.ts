import { useState } from 'react'
import { flushSync } from 'react-dom'

/**
 * Field errors are keyed by the field's `name` and handed to React Aria's
 * <Form validationErrors>, which marks the input aria-invalid, links the
 * message via aria-describedby, and clears it once the user edits the field.
 */
export type FormErrors = Record<string, string>

export function useFormErrors() {
  const [errors, setErrors] = useState<FormErrors>({})
  /** Show `next`, focus the first invalid field, and return whether the form is valid. */
  const check = (form: HTMLFormElement, next: FormErrors) => {
    flushSync(() => setErrors(next))
    form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
    return Object.keys(next).length === 0
  }
  return { errors, check }
}
