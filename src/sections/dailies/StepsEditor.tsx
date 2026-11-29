import { useState } from 'react'
import { ArrowDown, ArrowUp, ExternalLink, Lightbulb, Pencil, Plus, Trash2 } from 'lucide-react'
import { buttonClass } from '../../components/buttonStyles'
import { IconButton } from '../../components/IconButton'
import { TextForm, type TextField } from '../../components/TextForm'
import { normalizeUrl } from '../../lib/url'
import type { DailyStep } from '../../types'

const newStepId = () => (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`).slice(0, 12)

function stepFields(step?: DailyStep): TextField[] {
  return [
    { name: 'text', placeholder: 'Step, e.g. Apply to at least 2 positions', initial: step?.text, required: true },
    {
      name: 'url',
      placeholder: 'Link (optional), e.g. linkedin.com/jobs',
      initial: step?.url,
      type: 'url',
      validate: (v) => (v && !normalizeUrl(v) ? "That doesn't look like a web address" : null),
    },
  ]
}

interface StepsEditorProps {
  steps: DailyStep[]
  /** Saved straight away (not with the daily's Save button). */
  onChange: (steps: DailyStep[]) => void
  /** Hard dailies without steps get a nudge to break them down. */
  showHardHint: boolean
}

/** Add, edit, delete and reorder a daily's steps. Shown under the daily's edit form. */
export function StepsEditor({ steps, onChange, showHardHint }: StepsEditorProps) {
  const [editingId, setEditingId] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)

  const move = (i: number, by: -1 | 1) => {
    const next = [...steps]
    ;[next[i], next[i + by]] = [next[i + by], next[i]]
    onChange(next)
  }

  return (
    <div role="group" aria-label="Steps" className="mt-2 rounded-xl border border-line/70 p-2">
      <p className="px-1 text-sm font-medium">
        Steps <span className="font-normal text-muted">· saved as you go</span>
      </p>
      {showHardHint && steps.length === 0 && (
        <p className="mt-1 flex items-start gap-1.5 rounded-lg bg-hard/10 px-2 py-1.5 text-sm text-hard">
          <Lightbulb size={15} className="mt-0.5 shrink-0" aria-hidden />
          Add steps to make this easier: small, concrete actions you can just start on.
        </p>
      )}
      {steps.length > 0 && (
        <ol className="mt-1 space-y-0.5">
          {steps.map((step, i) =>
            editingId === step.id ? (
              <li key={step.id} className="py-1">
                <TextForm
                  fields={stepFields(step)}
                  submitLabel="Save step"
                  onSubmit={(v) => {
                    onChange(steps.map((s) => (s.id === step.id ? { ...s, text: v.text, url: normalizeUrl(v.url) } : s)))
                    setEditingId(null)
                  }}
                  onCancel={() => setEditingId(null)}
                />
              </li>
            ) : (
              <li key={step.id} className="flex items-center gap-0.5 rounded-lg pl-1 hover:bg-surface-hover/70">
                <span className="w-5 shrink-0 text-xs text-muted tabular-nums">{i + 1}.</span>
                <span className="min-w-0 flex-1 truncate py-2 text-sm">{step.text}</span>
                {step.url && <ExternalLink size={13} className="shrink-0 text-muted" aria-label="Has a link" />}
                <IconButton label={`Move step "${step.text}" up`} disabled={i === 0} onClick={() => move(i, -1)}>
                  <ArrowUp size={15} />
                </IconButton>
                <IconButton label={`Move step "${step.text}" down`} disabled={i === steps.length - 1} onClick={() => move(i, 1)}>
                  <ArrowDown size={15} />
                </IconButton>
                <IconButton label={`Edit step "${step.text}"`} onClick={() => setEditingId(step.id)}>
                  <Pencil size={15} />
                </IconButton>
                <IconButton label={`Delete step "${step.text}"`} tone="danger" onClick={() => onChange(steps.filter((s) => s.id !== step.id))}>
                  <Trash2 size={15} />
                </IconButton>
              </li>
            ),
          )}
        </ol>
      )}
      <div className="mt-1">
        {adding ? (
          <TextForm
            fields={stepFields()}
            submitLabel="Add step"
            onSubmit={(v) => onChange([...steps, { id: newStepId(), text: v.text, url: normalizeUrl(v.url) }])}
            onCancel={() => setAdding(false)}
            clearOnSubmit
          />
        ) : (
          <button type="button" onClick={() => setAdding(true)} className={buttonClass('ghost', 'sm')}>
            <Plus size={15} /> Add step
          </button>
        )}
      </div>
    </div>
  )
}
