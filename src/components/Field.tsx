import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import {
  FieldError,
  Input,
  Label,
  SearchField as AriaSearchField,
  Text,
  TextArea,
  TextField as AriaTextField,
} from 'react-aria-components'
import { Button } from './Button'
import { Icon } from './ui'
import { useT } from '../lib/i18n'
import { textDir } from '../lib/textDir'
import s from './Field.module.css'

function Clear({ label, clear }: { label: string; clear: () => void }) {
  const { t } = useT()
  return (
    <Button
      slot={null}
      className={s.clear}
      aria-label={t('clearField', { label })}
      preventFocusOnPress
      onPress={(e) => {
        e.target.parentElement?.querySelector<HTMLInputElement>('input,textarea')?.focus()
        clear()
      }}
    >
      <Icon name="close" size={15} />
    </Button>
  )
}

export function TextField({
  label,
  value,
  onChange,
  name,
  isRequired,
  autoFocus,
  type,
  autoComplete,
  hideLabel = false,
  rows,
  maxLength,
  placeholder,
  ltr = false,
  className,
  onKeyDown,
  onFocusChange,
  enterKeyHint,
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
  /** The label is for screen readers only. */
  hideLabel?: boolean
  /** Makes it a multi-line field. */
  rows?: number
  maxLength?: number
  placeholder?: string
  /** Always left-to-right (keys, model ids), even in the Hebrew UI. */
  ltr?: boolean
  className?: string
  onKeyDown?: (e: KeyboardEvent) => void
  onFocusChange?: (focused: boolean) => void
  /** The label of a phone keyboard's Enter key. */
  enterKeyHint?: 'send' | 'done' | 'go' | 'next' | 'search' | 'enter'
}) {
  const { lang } = useT()
  // Usernames and passwords are always left-to-right too.
  const dir = ltr || (type && type !== 'text') ? 'ltr' : textDir(value, lang)
  return (
    <AriaTextField
      className={['field', s.root, className].filter(Boolean).join(' ')}
      value={value}
      onChange={onChange}
      name={name}
      isRequired={isRequired}
      maxLength={maxLength}
      autoFocus={autoFocus}
      type={type === 'username' ? 'text' : type}
      autoComplete={autoComplete}
      onKeyDown={onKeyDown}
      onFocusChange={onFocusChange}
    >
      <Label className={hideLabel ? 'sr-only' : undefined}>{label}</Label>
      <div className={s.wrap}>
        {rows ? (
          <TextArea className={s.input} dir={dir} rows={rows} placeholder={placeholder} enterKeyHint={enterKeyHint} />
        ) : (
          <Input
            className={s.input}
            dir={dir}
            placeholder={placeholder}
            enterKeyHint={enterKeyHint}
            {...(type === 'username' || ltr ? { autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false } : {})}
          />
        )}
        {value && <Clear label={label} clear={() => onChange('')} />}
      </div>
      <FieldError className={s.error} />
    </AriaTextField>
  )
}

/** A search box: Enter submits, Escape clears. */
export function SearchField({
  label,
  value,
  onChange,
  onSubmit,
  placeholder,
  onScan,
  autoFocus = true,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  onScan?: () => void
  onSubmit?: () => void
  placeholder?: string
  autoFocus?: boolean
}) {
  const { lang, t } = useT()
  return (
    <AriaSearchField className="field grow" value={value} onChange={onChange} onSubmit={onSubmit} autoFocus={autoFocus}>
      <Label className="sr-only">{label}</Label>
      <div className={s.wrap}>
        {onScan && (
          <Button slot={null} className={s.scan} onPress={onScan} aria-label={t('scan')}>
            <Icon name="barcode" />
          </Button>
        )}
        <Input dir={textDir(value, lang)} placeholder={placeholder} enterKeyHint="search" />
        {value && <Clear label={label} clear={() => onChange('')} />}
      </div>
    </AriaSearchField>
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
  error,
  isRequired,
  integer = false,
  shortUnit = false,
  compact = false,
  selectOnClick = false,
}: {
  label: string
  value: number | '' | undefined
  onChange: (v: number | '') => void
  /** kept for call-site readability; decimals are allowed unless `integer` */
  step?: string
  suffix?: string
  placeholder?: string
  name?: string
  isRequired?: boolean
  error?: string
  integer?: boolean
  /** Five digits and a short unit beside them. */
  shortUnit?: boolean
  /** Tighter padding and a small one-line label, for dense grids. */
  compact?: boolean
  selectOnClick?: boolean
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
      isRequired={isRequired}
      isInvalid={error ? true : undefined}
      onBlur={() => setText(fmtNum(value))}
      onChange={(v) => {
        const raw = v.replace(',', '.').replace(/\s/g, '')
        if (!(integer ? /^\d*$/ : /^\d*\.?\d*$/).test(raw)) return
        setText(raw)
        onChange(raw === '' || raw === '.' ? '' : Number(raw))
      }}
    >
      <Label className={s.label}>{label}</Label>
      <div className={`${s.wrap}${suffix ? ` ${s.hasSuffix}` : ''}${shortUnit ? ` ${s.shortUnit}` : ''}`}>
        <Input
          ref={ref}
          className={`${s.input} ${s.num}`}
          inputMode={integer ? 'numeric' : 'decimal'}
          autoComplete="off"
          dir="ltr"
          placeholder={placeholder}
          onClick={(e) => {
            if (selectOnClick) {
              e.currentTarget.select()
              return
            }
            // In Hebrew the empty part of the field lies before the number, and a tap there put the cursor in front of
            // it, where backspace does nothing: it goes to the end instead.
            const { value: v, selectionEnd } = e.currentTarget
            if (selectionEnd === 0) e.currentTarget.setSelectionRange(v.length, v.length)
          }}
        />
        {text && (
          <Clear
            label={label}
            clear={() => {
              setText('')
              onChange('')
            }}
          />
        )}
        {suffix && (
          <Text slot="description" className={s.suffix}>
            {suffix}
          </Text>
        )}
      </div>
      <FieldError className={s.error}>{error}</FieldError>
    </AriaTextField>
  )
}
