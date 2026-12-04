import { useEffect, useRef, useState } from 'react'
import { FieldError, Input, Label, Text, TextField as AriaTextField } from 'react-aria-components'
import s from './Field.module.css'

export function TextField({
  label,
  value,
  onChange,
  name,
  isRequired,
  autoFocus,
  type,
  autoComplete,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  name?: string
  isRequired?: boolean
  autoFocus?: boolean
  /** 'username': plain text that phone keyboards shouldn't capitalize or correct. */
  type?: 'text' | 'username' | 'password'
  autoComplete?: string
}) {
  return (
    <AriaTextField
      className={`field ${s.root}`}
      value={value}
      onChange={onChange}
      name={name}
      isRequired={isRequired}
      autoFocus={autoFocus}
      type={type === 'username' ? 'text' : type}
      autoComplete={autoComplete}
    >
      <Label>{label}</Label>
      {/* Usernames and passwords are always left-to-right, even in the Hebrew UI. */}
      <Input
        className={s.input}
        dir={type && type !== 'text' ? 'ltr' : value ? 'auto' : undefined}
        {...(type === 'username' ? { autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false } : {})}
      />
      <FieldError className={s.error} />
    </AriaTextField>
  )
}

const fmtNum = (v: number | '' | undefined) => (v === '' || v === undefined || Number.isNaN(v) ? '' : String(v))

/**
 * Numeric input built on a text field: native type="number" drops a trailing
 * "." while typing (so "72." can't become "72.5") and misbehaves in RTL.
 * Accepts "." or "," as the decimal separator and reports every keystroke, so
 * live totals update as you type (React Aria's NumberField only commits on blur).
 * The unit is the field's description, so screen readers announce it.
 */
export function NumberField({
  label,
  value,
  onChange,
  suffix,
  placeholder,
  name,
  integer = false,
  compact = false,
}: {
  label: string
  value: number | '' | undefined
  onChange: (v: number | '') => void
  /** kept for call-site readability; decimals are allowed unless `integer` */
  step?: string
  suffix?: string
  placeholder?: string
  name?: string
  integer?: boolean
  /** Tighter padding and a small one-line label, for dense grids. */
  compact?: boolean
}) {
  const [text, setText] = useState(fmtNum(value))
  const ref = useRef<HTMLInputElement>(null)
  // Follow outside changes (e.g. a preset or chip), but never rewrite the field while it's being edited.
  useEffect(() => {
    if (document.activeElement === ref.current) return
    setText(fmtNum(value))
  }, [value])
  return (
    <AriaTextField
      className={`field ${s.root}${compact ? ` ${s.compact}` : ''}`}
      name={name}
      value={text}
      onBlur={() => setText(fmtNum(value))}
      onChange={(v) => {
        const raw = v.replace(',', '.').replace(/\s/g, '')
        if (!(integer ? /^\d*$/ : /^\d*\.?\d*$/).test(raw)) return
        setText(raw)
        onChange(raw === '' || raw === '.' ? '' : Number(raw))
      }}
    >
      <Label className={s.label}>{label}</Label>
      <div className={suffix ? `${s.wrap} ${s.hasSuffix}` : s.wrap}>
        <Input
          ref={ref}
          className={`${s.input} ${s.num}`}
          inputMode={integer ? 'numeric' : 'decimal'}
          autoComplete="off"
          dir="ltr"
          placeholder={placeholder}
        />
        {suffix && (
          <Text slot="description" className={s.suffix}>
            {suffix}
          </Text>
        )}
      </div>
      <FieldError className={s.error} />
    </AriaTextField>
  )
}
