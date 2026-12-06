import { StudentProfileLink } from './student-profile-link'
import { MarksInput } from './marks-input'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useWorkspaceToast } from '../../components/workspace-notifications'
import type { Assignment, GroupResult, Membership, Test } from '../../domain/classroom'
import { errorMessage, needsAssignmentRefresh, type Backend } from '../../data/backend'
import { loadPages } from '../../data/load-pages'
import { CheckOption, Notice, SelectField } from '../../components/classroom'
import { Button } from '../../components/ui/button'
import { Card, CardContent } from '../../components/ui/card'
import { Field, FieldLabel, FieldError } from '../../components/ui/field'
import { Input } from '../../components/ui/input'
import { collectFieldErrors, type FieldErrors } from '../../lib/field-errors'
import { groupSchema, visibleGroupErrors } from './group-validation'

type Props = {
  client: Backend
  test: Test
  assignments: Assignment[]
  roster: Map<string, Membership>
  refresh: () => Promise<boolean>
}

export function GroupMarks({ client, test, assignments, roster, refresh }: Props) {
  const toast = useWorkspaceToast()
  const [open, setOpen] = useState(false)
  const [kind, setKind] = useState<'group' | 'team'>('group')
  const [label, setLabel] = useState('')
  const [marks, setMarks] = useState('')
  const [members, setMembers] = useState<string[]>([])
  const [answers, setAnswers] = useState<Record<number, string>>({})
  const [points, setPoints] = useState<Record<number, string>>({})
  const [saveErrors, setErrors] = useState<FieldErrors>({})
  const [attempted, setAttempted] = useState(false)
  const [touched, setTouched] = useState<Set<string>>(new Set())
  const [review, setReview] = useState('')
  const [busy, setBusy] = useState(false)
  const [history, setHistory] = useState<GroupResult[]>([])
  const [loadError, setLoadError] = useState(false)
  const [retrying, setRetrying] = useState(false)
  const [historyAttempt, setHistoryAttempt] = useState(0)
  const retry = useRef<{ body: string; id: string } | null>(null)
  const version = [...new Set(assignments.flatMap(a => a.group_id ? [a.group_id] : []))].sort().join(',')
  useEffect(() => {
    if (!version) return
    const controller = new AbortController()
    const signal = controller.signal
    void loadPages((from, to) =>
      client.rpc('get_test_groups', { p_test_id: test.id })
        .order('approved_at').order('group_id').range(from, to).abortSignal(signal), signal)
      .then(rows => {
        if (!signal.aborted) {
          setLoadError(false)
          setHistory(rows)
        }
      })
      .catch(() => {
        if (!signal.aborted) setLoadError(true)
      })
      .finally(() => {
        if (!signal.aborted) setRetrying(false)
      })
    return () => controller.abort()
  }, [client, test.id, version, historyAttempt])
  const name = (id: string) => roster.get(id)?.display_name ?? 'Former student'
  const eligible = assignments.filter(
    (a) => a.approved_marks === null && !a.absent_at && roster.has(a.student_id),
  )
  const selected = eligible.filter((a) => members.includes(a.student_id))
  const records = Object.entries(answers)
    .filter(([, id]) => id)
    .map(([i, id]) => ({ question_index: Number(i), student_id: id, points: points[Number(i)] ?? '' }))
  const total = kind === 'team'
    ? (Math.round(records.reduce((sum, answer) => sum + (Number(answer.points) || 0), 0) * 100) / 100).toString()
    : marks
  const parsed = groupSchema(test.max_marks, test.questions.length, new Set(eligible.map(a => a.student_id)))
    .safeParse({ kind, label, marks: total, members, answers: kind === 'team' ? records : [] })
  const incomplete = kind === 'team' && test.questions.some((_, i) => answers[i] === undefined)
  const errors: FieldErrors = {
    ...saveErrors,
    ...visibleGroupErrors({
      ...(!parsed.success ? collectFieldErrors(parsed.error) : {}),
      ...(incomplete ? { answers: 'Choose who answered each question, or mark it unanswered.' } : {}),
    }, touched, attempted, records.map(answer => answer.question_index)),
  }
  const snapshot = JSON.stringify([
    kind,
    label,
    total,
    members,
    records,
    selected.map((a) => a.submitted_at),
  ])
  const staleSelection = members.length !== selected.length
  const confirming = review === snapshot
  function change(...fields: string[]) {
    setReview('')
    setErrors({})
    setTouched(current => new Set([...current, ...fields]))
  }
  async function save(event: FormEvent) {
    event.preventDefault()
    if (busy || staleSelection) return
    setAttempted(true)
    if (!parsed.success || incomplete) {
      requestAnimationFrame(() => {
        const first = document.querySelector<HTMLElement>('#shared-marks [aria-invalid="true"]')
        const control = first instanceof HTMLFieldSetElement
          ? first.querySelector<HTMLElement>('[aria-invalid="true"] input, input[aria-invalid="true"], select[aria-invalid="true"], button')
          : first
        const target = control ?? first
        target?.focus()
      })
      return
    }
    if (!confirming) {
      setReview(snapshot)
      return
    }
    const body = {
      p_test_id: test.id,
      p_kind: kind,
      p_label: parsed.data.label,
      p_marks: parsed.data.marks,
      p_members: selected.map(({ student_id, submitted_at }) => ({ student_id, submitted_at })),
      p_answers: parsed.data.answers,
    }
    if (retry.current?.body !== snapshot)
      retry.current = { body: snapshot, id: crypto.randomUUID() }
    setBusy(true)
    const notification = toast.loading('Approving shared marks…')
    try {
      const { error } = await client.rpc('approve_group_marks', {
        ...body,
        p_group_id: retry.current.id,
      })
      if (error) throw error
      toast.success(`${kind === 'team' ? 'Team' : 'Group'} results approved for ${selected.length} students`, { id: notification })
      setOpen(false)
      setLabel('')
      setMarks('')
      setMembers([])
      setAnswers({})
      setPoints({})
      setAttempted(false)
      setTouched(new Set())
      setReview('')
      setErrors({})
      retry.current = null
      await refresh()
    } catch (error) {
      toast.error('Shared marks weren’t approved. Check the details and try again.', { id: notification })
      setErrors({ save: errorMessage(error) })
      setReview('')
      if (needsAssignmentRefresh(error)) await refresh()
    } finally {
      setBusy(false)
    }
  }
  if (eligible.length < 2 && !history.length && !loadError) return null

  return (
    <Card className="min-w-0">
      <CardContent className="grid min-w-0 gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2>Group and team marks</h2>
          {eligible.length >= 2 && (
            <Button
              variant="outline"
              disabled={busy}
              aria-expanded={open}
              onClick={() => {
                change()
                setOpen(!open)
              }}
            >
              {open ? 'Close' : 'Record shared marks'}
            </Button>
          )}
        </div>
        {loadError && (
          <Notice error>
            {retrying ? 'Loading group details…' : 'Could not load group details.'}{' '}
            <Button variant="outline" aria-disabled={retrying} onClick={() => {
              if (retrying) return
              setRetrying(true)
              setHistoryAttempt((attempt) => attempt + 1)
            }}>Try again</Button>
          </Notice>
        )}
        {history.map((g) => (
          <details key={g.group_id} className="min-w-0 wrap-anywhere rounded-lg border p-3">
            <summary className="cursor-pointer">
              {g.kind === 'team' ? 'Team' : 'Group'} · {g.label} · {g.marks} / {test.max_marks}
            </summary>
            <div className="my-2 flex flex-wrap gap-2">
              {g.student_ids.map(id => roster.has(id)
                ? <StudentProfileLink key={id} studentId={id} name={name(id)} showName />
                : <span key={id} className="text-sm text-muted-foreground">{name(id)}</span>)}
            </div>
            {g.kind === 'team' &&
              test.questions.map((question, index) => {
                const answer = g.answers.find((a) => a.question_index === index)
                return (
                  <p key={index}>
                    Q{index + 1}. {question.text} ·{' '}
                    {answer ? <>
                      {roster.has(answer.student_id)
                        ? <StudentProfileLink studentId={answer.student_id} name={name(answer.student_id)} showName />
                        : name(answer.student_id)}
                      {answer.points === undefined ? ' · Points not recorded' : ` · ${answer.points} points`}
                    </> : 'Unanswered · 0 points'}
                  </p>
                )
              })}
          </details>
        ))}
        {open && eligible.length >= 2 && (
          <form id="shared-marks" onSubmit={save} noValidate>
            <fieldset disabled={busy} className="grid min-w-0 gap-4">
              <div className="grid items-start gap-3 md:grid-cols-2">
                <SelectField
                  label="Scoring mode"
                  value={kind}
                  options={[
                    { id: 'group', name: 'Group' },
                    { id: 'team', name: 'Team' },
                  ]}
                  onChange={(v) => {
                    change()
                    setKind(v === 'team' ? 'team' : 'group')
                  }}
                />
                <Field>
                  <FieldLabel htmlFor="shared-name">Group or team name</FieldLabel>
                  <Input
                    id="shared-name"
                    value={label}
                    maxLength={80}
                    placeholder="e.g. Blue team"
                    aria-invalid={!!errors.label}
                    aria-describedby="shared-name-error"
                    onChange={(e) => {
                      change('label')
                      setLabel(e.target.value)
                    }}
                    onBlur={() => change('label')}
                  />
                  <FieldError id="shared-name-error">{errors.label}</FieldError>
                </Field>
              </div>
              <fieldset className="grid gap-2" tabIndex={-1} aria-invalid={!!errors.members} aria-describedby={errors.members ? 'shared-members-error' : undefined}>
                <legend>Students · {selected.length} selected</legend>
                <p className="text-sm text-muted-foreground">
                  Absent students and approved results are excluded. Each selected student
                  receives the full score.
                </p>
                <div className="grid max-h-64 gap-3 overflow-auto p-1 sm:grid-cols-2">
                  {eligible.map((a) => (
                    <div key={a.student_id} className="flex min-w-0 items-center gap-2 [&>[data-slot=field]]:min-w-0 [&>[data-slot=field]]:flex-1">
                      <CheckOption
                        checked={members.includes(a.student_id)}
                        isDisabled={busy}
                        onChange={(checked) => {
                          change('members')
                          setMembers(
                            checked
                              ? [...members, a.student_id]
                              : members.filter((id) => id !== a.student_id),
                          )
                          if (!checked)
                            setAnswers(
                              Object.fromEntries(
                                Object.entries(answers).filter(([, id]) => id !== a.student_id),
                              ),
                            )
                        }}
                      >
                        {name(a.student_id)}
                        {a.submitted_marks !== null ? ' · submitted ' + a.submitted_marks : ''}
                      </CheckOption>
                      <StudentProfileLink studentId={a.student_id} name={name(a.student_id)} />
                    </div>
                  ))}
                </div>
                {staleSelection && (
                  <Notice error>
                    Some students are no longer eligible. Check the remaining names.
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        change()
                        setMembers(selected.map((a) => a.student_id))
                        setAnswers({})
                      }}
                    >
                      Keep eligible students and reset answers
                    </Button>
                  </Notice>
                )}
                <FieldError id="shared-members-error">{errors.members}</FieldError>
              </fieldset>
              {kind === 'team' && (
                <fieldset className="grid gap-3" tabIndex={-1} aria-invalid={!!errors.answers} aria-describedby={errors.answers ? 'shared-answers-error' : undefined}>
                  <legend>Question points</legend>
                  <p className="text-sm text-muted-foreground">Credit each answer to this team. Unanswered questions earn zero points. The total cannot exceed {test.max_marks}.</p>
                  {test.questions.map((q, i) => (
                    <div key={i} className="min-w-0 wrap-anywhere">
                      <p>
                        {i + 1}. {q.text}
                      </p>
                      <SelectField
                        label={'Answered by · Q' + (i + 1)}
                        value={answers[i] ?? 'pending'}
                        error={(attempted || touched.has('answer.' + i)) && answers[i] === undefined ? 'Choose a student or Unanswered.' : undefined}
                        options={[
                          { id: 'pending', name: 'Choose a student' },
                          { id: '', name: 'Unanswered' },
                          ...selected.map((a) => ({
                            id: a.student_id,
                            name: name(a.student_id),
                          })),
                        ]}
                        onChange={(id) => {
                          change('answer.' + i)
                          const next = { ...answers, [i]: id }
                          if (id === 'pending') delete next[i]
                          setAnswers(next)
                          if (!id || id === 'pending') setPoints(current => { const updated = { ...current }; delete updated[i]; return updated })
                        }}
                      />
                      {answers[i] && (
                        <Field>
                          <FieldLabel htmlFor={'team-points-' + i}>Points earned · Q{i + 1}</FieldLabel>
                          <MarksInput id={'team-points-' + i} maxLength={32} value={points[i] ?? ''}
                            aria-invalid={!!errors[`answers.${records.findIndex(a => a.question_index === i)}.points`]}
                            aria-describedby={'team-points-error-' + i}
                            onChange={event => { change('points.' + i, 'marks'); setPoints(current => ({ ...current, [i]: event.target.value })) }}
                            onBlur={() => change('points.' + i, 'marks')} />
                          <FieldError id={'team-points-error-' + i}>{errors[`answers.${records.findIndex(a => a.question_index === i)}.points`]}</FieldError>
                        </Field>
                      )}
                    </div>
                  ))}
                  <FieldError id="shared-answers-error">{errors.answers}</FieldError>
                </fieldset>
              )}
              <Field>
                <FieldLabel htmlFor="shared-score">
                  {kind === 'team' ? 'Calculated team total' : 'Marks per student'} out of {test.max_marks}
                </FieldLabel>
                <MarksInput
                  id="shared-score"
                  value={total}
                  readOnly={kind === 'team'}
                  aria-invalid={!!errors.marks}
                  aria-describedby="shared-score-error"
                  onChange={(e) => {
                    change('marks')
                    setMarks(e.target.value)
                  }}
                  onBlur={() => { if (kind === 'group') change('marks') }}
                />
                <FieldError id="shared-score-error">{errors.marks}</FieldError>
              </Field>
              {confirming && (
                <p role="status" className="wrap-anywhere rounded-lg bg-muted p-3">
                  Approve {total} / {test.max_marks} for{' '}
                  {selected.map((a) => name(a.student_id)).join(', ')}? These results are final
                  and visible to students.
                </p>
              )}
              {errors.save && <Notice error>{errors.save}</Notice>}
              <Button type="submit" disabled={busy || staleSelection}>
                {busy ? 'Saving…' : confirming ? 'Approve shared marks' : 'Review shared marks'}
              </Button>
            </fieldset>
          </form>
        )}
      </CardContent>
    </Card>
  )
}
