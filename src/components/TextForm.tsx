import { useState, type FormEvent } from 'react'
import { buttonClass } from './buttonStyles'
import { DateField } from './DateField'
import { ScheduleField } from './ScheduleField'

export interface TextField {
  name: string
  placeholder: string
  initial?: string
  required?: boolean
  /**
   * "url" shows the URL keyboard on phones (validation is up to `validate`).
   * "date" shows a date picker with quick chips; the value is "YYYY-MM-DD" or "".
   * "number" shows a small number box (e.g. points); the value is still a string.
   * "weekdays" shows the schedule picker; the value is day numbers, e.g. "12345".
   * "choice" shows a row of options to pick one from (see `options`).
   */
  type?: 'text' | 'url' | 'date' | 'number' | 'weekdays' | 'choice'
  /** The options of a "choice" field. */
  options?: { value: string; label: string }[]
  /** Text after a number box, e.g. "pts". */
  suffix?: string
  /** Largest number allowed in a "number" box (default 999). */
  max?: number
  /** Return an error message to block saving, or null if the value is fine. */
  validate?: (value: string) => string | null
}

interface TextFormProps {
  fields: TextField[]
  submitLabel: string
  onSubmit: (values: Record<string, string>) => void
  onCancel?: () => void
  /** Empty the inputs after saving, so another item can be added straight away. */
  clearOnSubmit?: boolean
  /** Focus the first input when the form appears (default true). */
  autoFocus?: boolean
}

/**
 * A small form with one or more text inputs and Save/Cancel buttons.
 * Used for adding and editing items in every section.
 * Enter submits; Escape cancels.
 */
export function TextForm({ fields, submitLabel, onSubmit, onCancel, clearOnSubmit, autoFocus = true }: TextFormProps) {
  const initialValues = () => Object.fromEntries(fields.map((f) => [f.name, f.initial ?? '']))
  const [values, setValues] = useState<Record<string, string>>(initialValues)
  const [errors, setErrors] = useState<Record<string, string>>({})

  const canSubmit = fields.every((f) => !f.required || values[f.name].trim() !== '')

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (!canSubmit) return
    const trimmed = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v.trim()]))
    const found: Record<string, string> = {}
    for (const f of fields) {
      const error = f.validate?.(trimmed[f.name])
      if (error) found[f.name] = error
    }
    setErrors(found)
    if (Object.keys(found).length > 0) return
    onSubmit(trimmed)
    if (clearOnSubmit) setValues(initialValues())
  }

  return (
    <form
      onSubmit={handleSubmit}
      // Our own `validate` messages instead of the browser's tooltips (e.g. for max on number boxes).
      noValidate
      onKeyDown={(e) => e.key === 'Escape' && onCancel?.()}
      className="flex flex-col gap-2 rounded-xl border border-line bg-bg/60 p-2"
    >
      {fields.map((f, i) => (
        <div key={f.name}>
          {f.type === 'date' ? (
            <DateField
              value={values[f.name]}
              onChange={(value) => setValues((v) => ({ ...v, [f.name]: value }))}
              label={f.placeholder}
            />
          ) : f.type === 'weekdays' ? (
            <ScheduleField value={values[f.name]} onChange={(value) => setValues((v) => ({ ...v, [f.name]: value }))} />
          ) : f.type === 'choice' ? (
            <div role="radiogroup" aria-label={f.placeholder} className="flex flex-wrap items-center gap-1.5 px-1 text-sm">
              <span className="text-muted">{f.placeholder}</span>
              {f.options?.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  role="radio"
                  aria-checked={values[f.name] === o.value}
                  onClick={() => setValues((v) => ({ ...v, [f.name]: o.value }))}
                  className={`min-h-9 rounded-full border px-3 text-sm transition-colors motion-reduce:transition-none ${
                    values[f.name] === o.value ? 'border-accent bg-accent text-accent-fg' : 'border-line text-muted hover:bg-surface-hover hover:text-fg'
                  }`}
                >
                  {o.label}
                </button>
              ))}
            </div>
          ) : f.type === 'number' ? (
            // A small number box with a unit after it, e.g. [ 10 ] pts
            <label className="flex items-center gap-2 px-1 text-sm text-muted">
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={f.max ?? 999}
                step={1}
                value={values[f.name]}
                onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))}
                aria-label={f.placeholder}
                aria-invalid={!!errors[f.name]}
                className="w-20 rounded-lg border border-line bg-surface px-2 py-1.5 text-base text-fg tabular-nums outline-none focus:border-accent aria-invalid:border-danger sm:text-sm"
              />
              {f.suffix}
            </label>
          ) : (
            <input
              type="text"
              inputMode={f.type === 'url' ? 'url' : undefined}
              autoCapitalize={f.type === 'url' ? 'none' : undefined}
              value={values[f.name]}
              onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))}
              placeholder={f.placeholder}
              aria-label={f.placeholder}
              aria-invalid={!!errors[f.name]}
              autoFocus={autoFocus && i === 0}
              className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-base outline-none placeholder:text-muted focus:border-accent aria-invalid:border-danger sm:text-sm"
            />
          )}
          {errors[f.name] && <p className="mt-1 px-1 text-xs text-danger">{errors[f.name]}</p>}
        </div>
      ))}
      <div className="flex justify-end gap-2">
        {onCancel && (
          <button type="button" onClick={onCancel} className={buttonClass('ghost', 'md')}>
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={!canSubmit}
          className={buttonClass('primary', 'md')}
        >
          {submitLabel}
        </button>
      </div>
    </form>
  )
}
