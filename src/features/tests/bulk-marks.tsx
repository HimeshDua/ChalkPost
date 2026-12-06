import { Mascot } from '../../components/mascots'
import { useState, type FormEvent } from 'react'
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check'
import { CircleNotchIcon } from '@phosphor-icons/react/dist/csr/CircleNotch'
import './bulk-marks.css'
import type { Assignment, Membership, Test } from '../../domain/classroom'
import { approveMarks, errorMessage, needsAssignmentRefresh, type Backend } from '../../data/backend'
import { Button } from '../../components/ui/button'
import { Field, FieldError, FieldLabel } from '../../components/ui/field'
import { Notice } from '../../components/classroom'
import { feedbackForAction } from '../../lib/haptics'
import { MarksInput } from './marks-input'
import { marksValidator } from './validation'

export function BulkMarks({ assignments, avatars, roster, test, client, refresh, onClose }: {
  avatars: ReadonlyMap<string, string>
  assignments: Assignment[]; roster: Map<string, Membership>; test: Test; client: Backend
  refresh: () => Promise<boolean>; onClose: () => void
}) {
  const [entries] = useState(() => assignments.filter(item => item.approved_marks === null && !item.absent_at))
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(entries.map(item => [item.student_id, item.submitted_marks?.toString() ?? ''])))
  const [saved, setSaved] = useState<Set<string>>(new Set())
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [rejected, setRejected] = useState<Set<string>>(new Set())
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [blocked, setBlocked] = useState(false)
  const filled = entries.filter(item => !saved.has(item.student_id) && values[item.student_id]?.trim())
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || blocked || !filled.length) return
    const feedback = feedbackForAction(event.currentTarget)
    if (rejected.size) {
      feedback('error')
      document.getElementById('bulk-' + [...rejected][0])?.focus()
      return
    }
    const invalid: Record<string, string> = {}
    const parseMarks = marksValidator(test.max_marks)
    const parsed = filled.flatMap(assignment => {
      const result = parseMarks(values[assignment.student_id])
      if (!result.success) {
        invalid[assignment.student_id] = result.message
        return []
      }
      return [{ assignment, marks: result.data }]
    })
    setErrors(invalid)
    if (Object.keys(invalid).length) {
      feedback('error')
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
      const approvalMessage = `${completed} ${completed === 1 ? 'result' : 'results'} approved.`
      setMessage(approvalMessage)
      feedback('success')
      const updated = await refresh().catch(() => false)
      if (!updated) setMessage(approvalMessage + ' Refresh the page to see the latest results.')
    } catch (cause) {
      const conflict = needsAssignmentRefresh(cause)
      setBlocked(conflict)
      setErrors({ save: `${completed} ${completed === 1 ? 'result was' : 'results were'} approved before saving stopped. ${errorMessage(cause)}${conflict ? ' Close bulk entry and reopen it to review the latest marks.' : ' Saved results will be skipped when you retry.'}` })
      feedback('error')
      await refresh().catch(() => false)
    } finally {
      setBusy(false)
    }
  }
  function checkRow(id: string, value: string) {
    const result = value.trim() ? marksValidator(test.max_marks)(value) : null
    setErrors(current => ({ ...current, [id]: result && !result.success ? result.message : '' }))
  }
  return (
    <form onSubmit={save} noValidate aria-busy={busy} className="bulk-marks">
      <div className="bulk-marks-heading">
        <div>
          <h3 className="text-sm font-semibold">Bulk entry</h3>
          <p className="mt-1 text-xs text-muted-foreground">Blank marks stay unchanged.</p>
        </div>
        <span id="bulk-maximum" className="sr-only">Marks out of {test.max_marks}, up to two decimal places.</span>
      </div>
      <div className="bulk-marks-rows">
        {entries.map(assignment => {
          const id = assignment.student_id
          const name = roster.get(id)?.display_name ?? 'Former student'
          const done = saved.has(id)
          return <Field key={id} data-invalid={Boolean(errors[id])} className="bulk-marks-row">
            <FieldLabel htmlFor={'bulk-' + id} className="min-w-0 flex-wrap wrap-anywhere">
              <Mascot variant={avatars.get(id)} size={32} />
              <span className="grid min-w-0 gap-1"><span>{name}</span>
              {done ? <span className="bulk-marks-state"><CheckIcon aria-hidden size={14} />Approved</span>
                : assignment.submitted_marks !== null && <span className="bulk-marks-state">Submitted {assignment.submitted_marks}</span>}
              </span>
            </FieldLabel>
            <div className="bulk-marks-input">
              <MarksInput
                id={'bulk-' + id}
                value={values[id] ?? ''}
                disabled={busy || blocked || done}
                aria-invalid={Boolean(errors[id])}
                aria-describedby={errors[id] ? 'bulk-error-' + id : 'bulk-maximum'}
                maxLength={32}
                placeholder="&mdash;"
                onRejectedValue={message => {
                  setRejected(current => new Set([...current, id]))
                  setErrors(current => ({ ...current, [id]: message }))
                }}
                onChange={event => {
                  const value = event.target.value
                  setValues(current => ({ ...current, [id]: value }))
                  setRejected(current => {
                    const next = new Set(current)
                    next.delete(id)
                    return next
                  })
                  if (value !== '.') checkRow(id, value)
                  else setErrors(current => ({ ...current, [id]: '' }))
                }}
                onBlur={event => {
                  const value = event.target.value
                  if (!value.trim()) {
                    setRejected(current => {
                      const next = new Set(current)
                      next.delete(id)
                      return next
                    })
                    checkRow(id, value)
                  } else if (!rejected.has(id)) checkRow(id, value)
                }}
              />
              <span aria-hidden="true">/ {test.max_marks}</span>
            </div>
            {errors[id] && <FieldError id={'bulk-error-' + id} className="col-span-full text-xs">{errors[id]}</FieldError>}
          </Field>
        })}
      </div>
      {errors.save && <div className="bulk-marks-notice"><Notice error>{errors.save}</Notice></div>}
      {message && <p role="status" className="bulk-marks-notice text-sm">{message}</p>}
      <div className="bulk-marks-actions">
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Back</Button>
        <Button type="submit" disabled={busy || blocked || !filled.length}>
          {busy && <CircleNotchIcon aria-hidden className="motion-safe:animate-spin" />}
          {busy ? 'Approving\u2026' : filled.length ? `Approve ${filled.length} ${filled.length === 1 ? 'result' : 'results'}` : 'Approve results'}
        </Button>
      </div>
    </form>
  )
}
