import { createPortal } from 'react-dom'
import { FlagPennantIcon } from '@phosphor-icons/react/dist/csr/FlagPennant'
import { UsersThreeIcon } from '@phosphor-icons/react/dist/csr/UsersThree'
import { optionLabels, readQuestion } from './question-text'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '../../components/ui/dialog'
import { Mascot } from '../../components/mascots'
import { DisclosureCaret } from '../../components/disclosure-caret'
import { SubjectIcon } from '../../components/subject-icon'
import './group-marks.css'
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
import { feedbackForAction, outcomeFeedback } from '../../lib/haptics'
import { groupSchema, visibleGroupErrors } from './group-validation'

type Props = {
  actionSlot: HTMLDivElement | null
  client: Backend
  test: Test
  assignments: Assignment[]
  avatars: ReadonlyMap<string, string>
  roster: Map<string, Membership>
  refresh: () => Promise<boolean>
}

export function GroupMarks({ actionSlot, client, test, assignments, avatars, roster, refresh }: Props) {
  const toast = useWorkspaceToast()
  const [open, setOpen] = useState(false)
  const [kind, setKind] = useState<'group' | 'team'>('group')
  const [label, setLabel] = useState('')
  const [marks, setMarks] = useState('')
  const [members, setMembers] = useState<string[]>([])
  const [expanded, setExpanded] = useState<number | null>(null)
  const [answers, setAnswers] = useState<Record<number, string>>({})
  const [points, setPoints] = useState<Record<number, string>>({})
  const [saveErrors, setErrors] = useState<FieldErrors>({})
  const [rejected, setRejected] = useState<FieldErrors>({})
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
  const rejectionErrors: FieldErrors = kind === 'group'
    ? (rejected.marks ? { marks: rejected.marks } : {})
    : Object.fromEntries(records.flatMap((answer, index) => {
      const message = rejected['points.' + answer.question_index]
      return message ? [[`answers.${index}.points`, message]] : []
    }))
  const errors: FieldErrors = {
    ...saveErrors,
    ...visibleGroupErrors({
      ...(!parsed.success ? collectFieldErrors(parsed.error) : {}),
      ...(incomplete ? { answers: 'Choose who answered each question, or mark it unanswered.' } : {}),
    }, touched, attempted, records.map(answer => answer.question_index)),
    ...rejectionErrors,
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
  function reject(field: string, message: string) {
    change(field)
    setRejected(current => ({ ...current, [field]: message }))
  }
  function clearRejected(...fields: string[]) {
    setRejected(current => Object.fromEntries(Object.entries(current).filter(([field]) => !fields.includes(field))))
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || staleSelection) return
    setAttempted(true)
    if (!parsed.success || incomplete || Object.values(rejectionErrors).some(Boolean)) {
      outcomeFeedback('error')
      requestAnimationFrame(() => {
        const first = document.querySelector<HTMLElement>('#shared-marks :is(input, button, #shared-members)[aria-invalid="true"]') ?? document.querySelector<HTMLElement>('#shared-marks [aria-invalid="true"]')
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
      requestAnimationFrame(() => document.getElementById('shared-confirmation')?.focus())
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
    const feedback = feedbackForAction(event.currentTarget)
    setBusy(true)
    const notification = toast.loading('Approving shared marks…')
    try {
      const { error } = await client.rpc('approve_group_marks', {
        ...body,
        p_group_id: retry.current.id,
      })
      if (error) throw error
      toast.success(`${kind === 'team' ? 'Team' : 'Group'} results approved for ${selected.length} students`, { id: notification })
      feedback('success')
      setOpen(false)
      setLabel('')
      setMarks('')
      setMembers([])
      setAnswers({})
      setPoints({})
      setRejected({})
      setAttempted(false)
      setTouched(new Set())
      setReview('')
      setErrors({})
      retry.current = null
      await refresh().catch(() => false)
    } catch (error) {
      toast.error('Shared marks weren’t approved. Check the details and try again.', { id: notification })
      setErrors({ save: errorMessage(error) })
      feedback('error')
      requestAnimationFrame(() => document.getElementById('shared-save-error')?.focus())
      setReview('')
      if (needsAssignmentRefresh(error)) await refresh().catch(() => false)
    } finally {
      setBusy(false)
    }
  }
  const needsStudents = eligible.length < 2

  return (
    <Dialog open={open && eligible.length >= 2} onOpenChange={next => {
      if (busy) return
      setErrors({})
      setReview('')
      setAttempted(false)
      setTouched(new Set())
      setExpanded(null)
      setOpen(next)
    }}>
      {actionSlot && createPortal(needsStudents ? (
        <Button type="button" variant="outline" aria-disabled="true"
          title="Two eligible students are needed for group marks"
          onClick={() => toast.info('Group marks need two students without approved marks or an absence.')}>
          <UsersThreeIcon aria-hidden /> Group marks
        </Button>
      ) :
        <DialogTrigger disabled={busy} render={<Button variant="outline" />}>
          <UsersThreeIcon aria-hidden /> Group marks
        </DialogTrigger>, actionSlot
      )}
      {(history.length > 0 || loadError) && <Card className="shared-marks min-w-0">
        <CardContent className="shared-marks-content">
          <div className="shared-marks-heading">
            <h2>Shared marks history</h2>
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
            <details key={g.group_id} className="shared-history min-w-0 wrap-anywhere">
              <summary className="flex cursor-pointer items-center justify-between gap-3">
                <span>{g.kind === 'team' ? 'Team' : 'Group'} · {g.label} · {g.marks} / {test.max_marks}</span>
                <DisclosureCaret />
              </summary>
              <div className="my-2 flex flex-wrap gap-2">
                {g.student_ids.map(id => roster.has(id)
                  ? <StudentProfileLink key={id} studentId={id} name={name(id)} avatar={avatars.get(id)} showName />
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
                          ? <StudentProfileLink studentId={answer.student_id} name={name(answer.student_id)} avatar={avatars.get(answer.student_id)} showName />
                          : name(answer.student_id)}
                        {answer.points === undefined ? ' · Points not recorded' : ` · ${answer.points} points`}
                      </> : 'Unanswered · 0 points'}
                    </p>
                  )
                })}
            </details>
          ))}
        </CardContent>
      </Card>}
      <DialogContent showCloseButton={!busy} className="shared-dialog min-w-0 gap-0 bg-muted p-1 sm:max-w-xl min-[52rem]:max-w-[min(66rem,calc(100vw-3rem))]">
        <header className="flex min-w-0 items-center gap-3 px-3 py-3 pr-12">
          <SubjectIcon subject={test.subject} size={36} />
          <div className="min-w-0">
            <DialogTitle className="font-semibold leading-snug">Group and team marks</DialogTitle>
            <DialogDescription className="mt-1 truncate" title={test.title}>{test.title}</DialogDescription>
          </div>
        </header>
        <form id="shared-marks" className="shared-marks-form" onSubmit={save} noValidate>
          <div className="shared-scroll">
            <fieldset disabled={busy} className="shared-columns" data-mode={kind}>
              <div className="shared-column shared-setup">
                <div className="shared-identity">
                  <SelectField
                    label="Scoring mode"
                    value={kind}
                    options={[
                      { id: 'group', name: 'Group', icon: <UsersThreeIcon aria-hidden size={18} weight="duotone" /> },
                      { id: 'team', name: 'Team', icon: <FlagPennantIcon aria-hidden size={18} weight="duotone" /> },
                    ]}
                    onChange={(v) => {
                      change()
                      setKind(v === 'team' ? 'team' : 'group')
                    }}
                  />
                  <Field>
                    <FieldLabel htmlFor="shared-name">Name</FieldLabel>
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
                <fieldset className="shared-members" tabIndex={-1} aria-invalid={!!errors.members} aria-describedby={errors.members ? 'shared-members-error' : undefined}>
                  <legend>Students{selected.length > 0 && <span className="shared-selection-count">{selected.length} selected</span>}</legend>

                  <FieldError id="shared-members-error">{errors.members}</FieldError>
                  <div className="shared-student-list">
                    {eligible.map((a) => (
                      <div key={a.student_id} className="shared-student">
                        <StudentProfileLink studentId={a.student_id} name={name(a.student_id)} avatar={avatars.get(a.student_id) ?? ''} />
                        <CheckOption
                          checked={members.includes(a.student_id)}
                          isDisabled={busy}
                          onChange={(checked) => {
                            change()
                            setMembers(
                              checked
                                ? [...members, a.student_id]
                                : members.filter((id) => id !== a.student_id),
                            )
                            if (!checked) {
                              const removed = Object.entries(answers).filter(([, id]) => id === a.student_id).map(([index]) => Number(index))
                              clearRejected(...removed.map(index => 'points.' + index))
                              setPoints(current => Object.fromEntries(Object.entries(current).filter(([index]) => !removed.includes(Number(index)))))
                              setAnswers(
                                Object.fromEntries(
                                  Object.entries(answers).filter(([, id]) => id !== a.student_id),
                                ),
                              )
                            }
                          }}
                        >
                          <span className="grid min-w-0 flex-1 gap-0.5">
                            <span className="wrap-anywhere">{name(a.student_id)}</span>
                            {a.submitted_marks !== null && <span className="text-xs font-normal text-muted-foreground">Submitted {a.submitted_marks}</span>}
                          </span>
                        </CheckOption>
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
                          setPoints({})
                          setRejected(current => current.marks ? { marks: current.marks } : {})
                        }}
                      >
                        Keep eligible students and reset answers
                      </Button>
                    </Notice>
                  )}
                </fieldset>
              </div>
              <div className="shared-column shared-scoring-column">
                {kind === 'team' && (
                  <fieldset className="shared-team-questions" tabIndex={-1} aria-invalid={!!errors.answers} aria-describedby={errors.answers ? 'shared-answers-error' : undefined}>
                    <legend>Question points</legend>
                    <div className="shared-scoring">
                      {test.questions.map((q, i) => {
                        const shown = expanded === i
                        const pointsError = errors[`answers.${records.findIndex(a => a.question_index === i)}.points`]
                        return (
                          <div key={i} className="shared-team-question">
                            <button
                              type="button"
                              className="shared-question-toggle"
                              aria-label={`Q${i + 1} details`}
                              aria-expanded={shown}
                              aria-controls={`shared-question-${i}`}
                              onClick={() => setExpanded(shown ? null : i)}
                            >
                              Q{i + 1} <DisclosureCaret size={15} />
                            </button>
                            <SelectField
                              label={`Answered by, Q${i + 1}`}
                              hideLabel
                              value={answers[i] ?? 'pending'}
                              error={(attempted || touched.has('answer.' + i)) && answers[i] === undefined ? 'Choose a student or Unanswered.' : undefined}
                              options={[
                                { id: 'pending', name: 'Choose a student' },
                                { id: '', name: 'Unanswered' },
                                ...selected.map((a) => ({
                                  id: a.student_id,
                                  name: name(a.student_id),
                                  icon: <Mascot variant={avatars.get(a.student_id)} size={22} />,
                                })),
                              ]}
                              onChange={(id) => {
                                change('answer.' + i)
                                const next = { ...answers, [i]: id }
                                if (id === 'pending') delete next[i]
                                setAnswers(next)
                                if (!id || id === 'pending') {
                                  clearRejected('points.' + i)
                                  setPoints(current => { const updated = { ...current }; delete updated[i]; return updated })
                                }
                              }}
                            />
                            <Field>
                              <FieldLabel className="sr-only" htmlFor={'team-points-' + i}>Points for Q{i + 1}</FieldLabel>
                              <MarksInput
                                id={'team-points-' + i}
                                maxLength={32}
                                disabled={!answers[i]}
                                placeholder="Points"
                                value={answers[i] === '' ? '0' : points[i] ?? ''}
                                aria-invalid={!!pointsError}
                                aria-describedby={pointsError ? 'team-points-error-' + i : undefined}
                                onRejectedValue={message => reject('points.' + i, message)}
                                onChange={event => {
                                  const value = event.target.value
                                  change('points.' + i, 'marks')
                                  clearRejected('points.' + i)
                                  setPoints(current => ({ ...current, [i]: value }))
                                }}
                                onBlur={() => change('points.' + i, 'marks')}
                              />
                            </Field>
                            {pointsError && <FieldError className="col-span-full" id={'team-points-error-' + i}>{pointsError}</FieldError>}
                            <div id={`shared-question-${i}`} hidden={!shown} className="shared-question-text">
                              {shown && <QuestionDetails text={q.text} />}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                    <FieldError id="shared-answers-error">{errors.answers}</FieldError>
                  </fieldset>
                )}
                <div className="shared-score-summary">
                  <Field>
                    <FieldLabel htmlFor="shared-score">
                      {kind === 'team' ? 'Team total' : 'Marks per student'}<span className="sr-only"> out of {test.max_marks}</span>
                    </FieldLabel>
                    <div className="shared-score-input">
                      <MarksInput
                        id="shared-score"
                        value={total}
                        readOnly={kind === 'team'}
                        onRejectedValue={message => reject('marks', message)}
                        aria-invalid={!!errors.marks}
                        aria-describedby="shared-score-error"
                        onChange={(e) => {
                          change('marks')
                          clearRejected('marks')
                          setMarks(e.target.value)
                        }}
                        onBlur={() => { if (kind === 'group') change('marks') }}
                      />
                      <span aria-hidden="true">/ {test.max_marks}</span>
                    </div>
                    <FieldError id="shared-score-error">{errors.marks}</FieldError>
                  </Field>
                </div>
                {confirming && (
                  <p id="shared-confirmation" tabIndex={-1} role="status" className="wrap-anywhere rounded-lg bg-muted p-3">
                    Approve {total} / {test.max_marks} for{' '}
                    {selected.map((a) => name(a.student_id)).join(', ')}? These results are final
                    and visible to students.
                  </p>
                )}
                {errors.save && <div id="shared-save-error" tabIndex={-1}><Notice error>{errors.save}</Notice></div>}
              </div>
            </fieldset>
          </div>
          <footer className="shared-actions">
            <Button type="button" variant="outline" disabled={busy} onClick={() => {
              setOpen(false)
              setReview('')
            }}>Cancel</Button>
            <Button type="submit" disabled={busy || staleSelection}>
              {busy ? 'Saving\u2026' : confirming ? 'Approve marks' : 'Review marks'}
            </Button>
          </footer>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function QuestionDetails({ text }: { text: string }) {
  const question = readQuestion(text)
  return (
    <>
      <p className="font-medium">{question.text}</p>
      {question.options && (
        <ol className="mt-2 grid gap-1">
          {question.options.map((option, index) => (
            <li key={optionLabels[index]} className="flex gap-2">
              <span className="text-muted-foreground">{optionLabels[index]}.</span>
              <span className="min-w-0">{option}</span>
            </li>
          ))}
        </ol>
      )}
    </>
  )
}
