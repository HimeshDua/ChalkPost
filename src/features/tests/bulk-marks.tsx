import { useState, type FormEvent } from 'react'
import type { Assignment, Membership, Test } from '../../domain/classroom'
import { approveMarks, errorMessage, needsAssignmentRefresh, type Backend } from '../../data/backend'
import { Button } from '../../components/ui/button'
import { Field, FieldError, FieldLabel } from '../../components/ui/field'
import { Notice } from '../../components/classroom'
import { MarksInput } from './marks-input'
import { marksSchema } from './validation'

export function BulkMarks({ assignments, roster, test, client, refresh, onClose }: {
  assignments: Assignment[]; roster: Map<string, Membership>; test: Test; client: Backend
  refresh: () => Promise<boolean>; onClose: () => void
}) {
  const [entries] = useState(() => assignments.filter(item => item.approved_marks === null && !item.absent_at))
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(entries.map(item => [item.student_id, item.submitted_marks?.toString() ?? ''])))
  const [saved, setSaved] = useState<Set<string>>(new Set())
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [blocked, setBlocked] = useState(false)
  const filled = entries.filter(item => !saved.has(item.student_id) && values[item.student_id]?.trim())
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || blocked || !filled.length) return
    const invalid: Record<string, string> = {}
    const parsed = filled.flatMap(assignment => {
      const result = marksSchema(test.max_marks).safeParse(values[assignment.student_id])
      if (!result.success) {
        invalid[assignment.student_id] = result.error.issues[0]?.message ?? 'Enter valid marks.'
        return []
      }
      return [{ assignment, marks: result.data }]
    })
    setErrors(invalid)
    if (Object.keys(invalid).length) {
      requestAnimationFrame(() => document.getElementById('bulk-' + Object.keys(invalid)[0])?.focus())
      return
    }
    setBusy(true)
    setMessage('')
    let completed = 0
    try {
      for (const { assignment, marks } of parsed) {
        await approveMarks(client, assignment, marks)
        completed++
        setSaved(current => new Set([...current, assignment.student_id]))
      }
      const updated = await refresh()
      setMessage(`${completed} ${completed === 1 ? 'result' : 'results'} approved.${updated ? '' : ' Refresh the page to see the latest results.'}`)
    } catch (cause) {
      const conflict = needsAssignmentRefresh(cause)
      setBlocked(conflict)
      setErrors({ save: `${completed} ${completed === 1 ? 'result was' : 'results were'} approved before saving stopped. ${errorMessage(cause)}${conflict ? ' Close bulk entry and reopen it to review the latest marks.' : ' Saved results will be skipped when you retry.'}` })
      await refresh()
    } finally {
      setBusy(false)
    }
  }
  return (
    <form onSubmit={save} noValidate aria-busy={busy} className="grid min-w-0 gap-4 border-t p-3">
      <p className="text-sm text-muted-foreground">Enter marks for several students, then approve them together. Blank rows stay unchanged. Submitted marks are filled in for review.</p>
      <div className="grid min-w-0 divide-y">
        {entries.map(assignment => {
          const id = assignment.student_id
          const name = roster.get(id)?.display_name ?? 'Former student'
          return <Field key={id} data-invalid={Boolean(errors[id])} className="grid min-w-0 grid-cols-[minmax(0,1fr)_6rem] items-center gap-2 py-3">
            <FieldLabel htmlFor={'bulk-' + id} className="min-w-0 wrap-anywhere">{name}{saved.has(id) && <span className="block text-xs text-muted-foreground">Approved</span>}</FieldLabel>
            <MarksInput id={'bulk-' + id} value={values[id] ?? ''} disabled={busy || blocked || saved.has(id)} aria-invalid={Boolean(errors[id])} aria-describedby={errors[id] ? 'bulk-error-' + id : 'bulk-maximum'} maxLength={32} onChange={event => { setValues(current => ({ ...current, [id]: event.target.value })); setErrors(current => ({ ...current, [id]: '' })) }} />
            {errors[id] && <FieldError id={'bulk-error-' + id} className="col-span-full">{errors[id]}</FieldError>}
          </Field>
        })}
      </div>
      <p id="bulk-maximum" className="text-sm text-muted-foreground">Marks out of {test.max_marks}. Up to two decimal places.</p>
      {errors.save && <Notice error>{errors.save}</Notice>}
      {message && <p role="status" className="text-sm">{message}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy || blocked || !filled.length}>{busy ? 'Approving results…' : `Approve ${filled.length} ${filled.length === 1 ? 'result' : 'results'}`}</Button>
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Close bulk entry</Button>
      </div>
    </form>
  )
}
