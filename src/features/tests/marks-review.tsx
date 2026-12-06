import { feedbackForAction, outcomeFeedback } from '../../lib/haptics'
import { WorkspaceHeading } from '../../components/workspace-heading'
import { Tabs } from '@base-ui/react/tabs'
import { Chip, GradeChip } from '../../components/ui/chip'
import { SubjectLabel } from '../../components/subject-icon'
import { Mascot } from '../../components/mascots'
import { BulkMarks } from './bulk-marks'
import { ResultExport } from './result-export'
import { studentPath } from '../classes/student-record'
import { Dot } from '../../components/dot'
import { MarksInput } from './marks-input'
import { AnswerKey } from '../ai/answer-key'
import { QuestionPaper } from './question-paper'
import { Tooltip, TooltipContent, TooltipTrigger } from '../../components/ui/tooltip'
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check'
import { CircleNotchIcon } from '@phosphor-icons/react/dist/csr/CircleNotch'
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/csr/MagnifyingGlass'
import { UserMinusIcon } from '@phosphor-icons/react/dist/csr/UserMinus'
import { ArrowCounterClockwiseIcon } from '@phosphor-icons/react/dist/csr/ArrowCounterClockwise'
import { useWorkspaceToast } from '../../components/workspace-notifications'
import { GroupMarks } from './group-marks'
import { sharedLabel } from '../../domain/classroom'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Button } from '../../components/ui/button'
import { Card } from '../../components/ui/card'
import {
  Field,
  FieldLabel,
  FieldError,
} from '../../components/ui/field'
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '../../components/ui/table'
import { Input } from '../../components/ui/input'
import type { Backend } from '../../data/backend'
import type {
  Assignment,
  ClassroomData,
  Membership,
  Test,
} from '../../domain/classroom'
import { marksValidator } from './validation'
import './teacher.css'
import './marks-review-rows.css'
import {
  approveMarks,
  setAssignmentAbsence,
  needsAssignmentRefresh,
  errorMessage,
} from '../../data/backend'
import { dateLabel, gradeResult, marksStatus } from '../../domain/classroom'
import {
  CheckOption,
  Empty,
  Notice,
  Status,
} from '../../components/classroom'
import { StudentLink } from './student-link'
type SaveProps = {
  client: Backend
  data: ClassroomData
  refresh: () => Promise<boolean>
}
type MarksEdit = {
  submittedAt: Assignment['submitted_at']
  value?: string
  rejected?: string
  validation?: string
}

function ReviewRow({
  visible,
  assignment,
  student,
  avatar,
  test,
  client,
  refresh,
  reportConflict,
}: {
  visible: boolean
  assignment: Assignment
  avatar?: string
  student: Membership | undefined
  test: Test
  client: Backend
  refresh: () => Promise<boolean>
  reportConflict: (message: string) => void
}) {
  const toast = useWorkspaceToast()
  const [edit, setEdit] = useState<MarksEdit>()
  const [outdatedAt, setOutdatedAt] = useState<Assignment['submitted_at']>()
  const submittedAt = assignment.submitted_at
  const currentEdit = edit?.submittedAt === submittedAt ? edit : undefined
  const marks = currentEdit?.value ?? assignment.submitted_marks?.toString() ?? ''
  const rejectedEdit = currentEdit?.rejected
  const marksError = currentEdit?.validation
  const outdated = outdatedAt === submittedAt
  const submissionNotice = outdated ? 'Reload this test to see the latest marks before approving.'
    : !currentEdit && edit?.value !== undefined ? 'The student submitted new marks. Review the updated score.' : ''
  function updateEdit(change: Omit<MarksEdit, 'submittedAt'>) {
    setEdit({ ...currentEdit, ...change, submittedAt })
  }
  const parseMarks = useMemo(() => marksValidator(test.max_marks), [test.max_marks])
  const parsed = parseMarks(marks)
  const [busy, setBusy] = useState<'marks' | 'absence' | null>(null)
  const [error, setError] = useState('')

  const approved = assignment.approved_marks
  const absent = assignment.absent_at !== null
  const name = student?.display_name ?? 'Student'
  const canSave = parsed.success && !rejectedEdit && !outdated && busy === null
  async function record(
    kind: 'marks' | 'absence',
    action: () => Promise<void>,
    advance = false,
  ) {
    if (busy) return
    setBusy(kind)
    setError('')
    reportConflict('')
    const notification = toast.loading(kind === 'absence' ? 'Updating attendance…' : 'Saving marks…')
    const heading = document.getElementById('marks-heading')
    const list = heading?.closest('section')
    const inputId = 'marks-' + assignment.student_id
    const inputs = Array.from(list?.querySelectorAll<HTMLInputElement>('.tc-marks-form input') ?? [])
    const index = inputs.findIndex(input => input.id === inputId)
    const following = index < 0 ? [] : inputs.slice(index + 1).map(input => input.id)
    const trigger = document.activeElement
    const route = window.location.hash
    const feedback = feedbackForAction(document.getElementById('review-row-' + assignment.student_id))
    let saved = false
    try {
      await action()
      saved = true
      toast.success(kind === 'absence' ? 'Attendance updated.' : 'Marks saved.', { id: notification })
      if (kind === 'marks') feedback('success')
      await refresh().catch(() => false)
    } catch (cause) {
      toast.error(
        needsAssignmentRefresh(cause) ? 'This student’s marks changed. Review the latest details.' : kind === 'absence' ? 'Attendance wasn’t updated. Try again.' : 'Marks weren’t saved. Try again.',
        { id: notification },
      )
      feedback('error')
      if (needsAssignmentRefresh(cause)) {
        if (kind === 'marks' && typeof cause === 'object' && cause && 'code' in cause && cause.code === '40001') {
          setOutdatedAt(submittedAt)
        }
        reportConflict(errorMessage(cause))
        await refresh().catch(() => false)
      } else setError(errorMessage(cause))
    } finally {
      setBusy(null)
      requestAnimationFrame(() => {
        if (window.location.hash !== route || !heading?.isConnected || heading.closest('[hidden]') ||
          (document.activeElement !== document.body && document.activeElement !== trigger)) return
        const row = document.getElementById('review-row-' + assignment.student_id)
        const current = document.getElementById(inputId)
        if (!saved && current && !current.matches(':disabled')) {
          current.focus()
          return
        }
        const movedToResults = saved && kind === 'marks' && row?.dataset?.result === 'approved'
        const next = saved && (advance || movedToResults) && following.map(id => document.getElementById(id))
          .find(input => input && !input.matches(':disabled') && !input.closest('[hidden]'))
        ;(next || row?.querySelector<HTMLElement>('a, button:enabled') || heading)
          .focus({ preventScroll: Boolean(movedToResults && !next) })
      })
    }
  }

  function approve(advance: boolean) {
    if (busy || outdated) return
    if (rejectedEdit || !parsed.success) {
      if (!rejectedEdit) updateEdit({ validation: parsed.message })
      outcomeFeedback('error')
      document.getElementById('marks-' + assignment.student_id)?.focus()
      return
    }
    void record('marks', () => approveMarks(client, assignment, parsed.data), advance)
  }

  function changeAbsence() {
    void record('absence', () =>
      setAssignmentAbsence(client, assignment, !absent),
    )
  }
  // Keep edits and pending saves attached to the submission while filters hide it.
  if (!visible) return null
  const identity = (
    <div className="tc-row-identity flex min-w-0 items-center gap-3 [&>svg]:shrink-0">
      <Mascot variant={avatar} size={32} />
      <div className="grid min-w-0 justify-items-start gap-1 wrap-anywhere">
        <strong className="text-sm font-semibold">{name}</strong>
        {marksStatus(assignment) === 'Awaiting marks'
          ? <span className="sr-only">Awaiting marks</span>
          : <Status label={marksStatus(assignment)} />}
        {assignment.group_label && <small>{sharedLabel(assignment)}</small>}
        {assignment.submitted_marks !== null && !absent && ((approved === null && !marks.trim()) || Number(approved ?? marks) !== assignment.submitted_marks) && (
          <small>Submitted {assignment.submitted_marks} / {test.max_marks}</small>
        )}
      </div>
    </div>
  )
  return (
    <TableRow id={'review-row-' + assignment.student_id} className="tc-review-row" data-result={approved !== null ? 'approved' : absent ? 'absent' : 'pending'}>
      <TableHead scope="row" className="tc-name">
        {student?.role === 'student' ? (
          <a
            href={'#' + studentPath(assignment.student_id)}
            target="_blank"
            rel="noopener"
            aria-label={name + ' · ' + marksStatus(assignment) + ' · View profile in a new tab'}
            className="block rounded-md text-foreground hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
          >
            {identity}
          </a>
        ) : identity}
      </TableHead>
      <TableCell className="tc-review-action-cell">
        {approved !== null ? (
          <div className="tc-approved-score">
            <strong>{approved} / {test.max_marks}</strong>
            <span><span className="sr-only">Grade </span><GradeChip grade={gradeResult(approved, test.max_marks).grade} /></span>
          </div>
        ) : absent ? (
          <Button
            variant="outline"
            type="button"
            disabled={busy !== null}
            onClick={changeAbsence}
            aria-label={`Undo absence for ${name}`}
            className="tc-restore-absence"
          >
            <ArrowCounterClockwiseIcon aria-hidden />
            {busy === 'absence' ? 'Restoring…' : 'Undo absence'}
          </Button>
        ) : (
          <form className="tc-marks-form" onSubmit={event => { event.preventDefault(); approve(false) }} noValidate aria-busy={busy !== null}>
            <Field data-invalid={Boolean(rejectedEdit || marksError)}>
              <FieldLabel className="sr-only" htmlFor={`marks-${assignment.student_id}`}>
                Marks for {name} out of {test.max_marks}, up to two decimal places
              </FieldLabel>
              <div className="tc-score-input">
                <MarksInput
                  id={`marks-${assignment.student_id}`}
                  enterKeyHint="next"
                  onKeyDown={event => {
                    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
                    event.preventDefault()
                    if (!event.repeat) approve(true)
                  }}
                  onRejectedValue={message => updateEdit({ rejected: message + (marks ? ' Re-enter the score to save.' : '') })}
                  aria-invalid={Boolean(rejectedEdit || marksError)}
                  aria-describedby={rejectedEdit || marksError ? `marks-error-${assignment.student_id}` : submissionNotice ? `marks-notice-${assignment.student_id}` : undefined}
                  type="text"
                  maxLength={32}
                  required
                  value={marks}
                  placeholder="—"
                  onChange={(event) => {
                    const value = event.target.value
                    updateEdit({ value, rejected: '', validation: value && (marksError || Number(value) > test.max_marks) ? parseMarks(value).message : '' })
                    setError('')
                  }}
                  onBlur={(event) => {
                    if (!event.target.value.trim()) {
                      if (rejectedEdit) updateEdit({ rejected: '' })
                    } else if (!rejectedEdit) {
                      const validation = parseMarks(event.target.value).message
                      if (validation !== (marksError ?? '')) updateEdit({ validation })
                    }
                  }}
                  disabled={busy !== null}
                />
                <label aria-hidden="true" htmlFor={`marks-${assignment.student_id}`}>/ {test.max_marks}</label>
              </div>
            </Field>
            <Tooltip>
              <TooltipTrigger
                type="submit" className="tc-row-save" render={<Button size="sm" variant={parsed.success && !rejectedEdit && !outdated ? 'default' : 'outline'} disabled={!canSave} />}
                disabled={!canSave}
                aria-label={assignment.submitted_marks === null ? `Save marks for ${name}` : `Approve marks for ${name}`}
              >
                {busy === 'marks' ? <CircleNotchIcon className="motion-safe:animate-spin" aria-hidden /> : <CheckIcon aria-hidden />}
                <span className={assignment.submitted_marks === null ? 'tc-row-save-label sr-only' : undefined}>{busy === 'marks' ? 'Saving\u2026' : assignment.submitted_marks === null ? 'Save' : 'Approve'}</span>
              </TooltipTrigger>
              <TooltipContent>{assignment.submitted_marks === null ? 'Save marks' : 'Approve marks'}</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger
                render={<Button variant="outline" type="button" />}
                disabled={busy !== null}
                onClick={changeAbsence}
                aria-label={`Mark absent for ${name}`}
                className="tc-absence"
              >
                {busy === 'absence' ? <CircleNotchIcon className="motion-safe:animate-spin" aria-hidden /> : <UserMinusIcon aria-hidden />}
                <span>Absent</span>
              </TooltipTrigger>
              <TooltipContent>Mark absent</TooltipContent>
            </Tooltip>
            {submissionNotice && <p id={`marks-notice-${assignment.student_id}`} role="status" className="col-span-full text-xs text-muted-foreground">{submissionNotice}</p>}
            {(rejectedEdit || marksError) && (
              <FieldError className="col-span-full text-left text-xs" id={`marks-error-${assignment.student_id}`}>
                {rejectedEdit || marksError}
              </FieldError>
            )}
          </form>
        )}
        {error && <Notice error>{error}</Notice>}
      </TableCell>
    </TableRow>
  )
}

export function MarksReview({
  client,
  data,
  refresh,
  test,
}: SaveProps & { test: Test }) {
  const [pendingOnly, setPendingOnly] = useState(false)
  const [search, setSearch] = useState('')
  const [conflict, setConflict] = useState('')
  const [actionSlot, setActionSlot] = useState<HTMLDivElement | null>(null)
  const [bulk, setBulk] = useState(false)
  const [reviewTab, setReviewTab] = useState('marks')
  const [openedKey, setOpenedKey] = useState(false)
  function closeBulk() {
    setBulk(false)
    requestAnimationFrame(() => {
      const target = document.getElementById('bulk-trigger') ?? document.getElementById('marks-heading')
      target?.focus()
    })
  }
  const all = data.assignments.filter(
    (assignment) => assignment.test_id === test.id,
  )
  const roster = new Map(
    data.memberships
      .filter((member) => member.class_id === test.class_id)
      .map((member) => [member.user_id, member]),
  )
  const avatars = new Map(data.profiles.map(profile => [profile.user_id, profile.avatar_key]))
  const pendingCount = all.filter(item => marksStatus(item) === 'Pending review').length
  const className = data.classes.find(group => group.id === test.class_id)?.name
  const query = search.trim().toLowerCase()
  const visible = new Set(
    all.filter(
      (item) =>
        (!pendingOnly || marksStatus(item) === 'Pending review') &&
        (roster.get(item.student_id)?.display_name ?? 'Student')
          .toLowerCase()
          .includes(query),
    ),
  )
  const complete = all.some(item => item.approved_marks !== null) &&
    all.every(item => item.approved_marks !== null || item.absent_at !== null)
  const entries = all.sort((first, second) =>
    Number(first.approved_marks !== null) - Number(second.approved_marks !== null) ||
    (roster.get(first.student_id)?.display_name ?? '').localeCompare(
      roster.get(second.student_id)?.display_name ?? '',
    ),
  )
  const marksBody = useRef<HTMLTableSectionElement>(null)
  const previousLayout = useRef<{ testId: string; rows: Map<string, number> } | null>(null)

  useLayoutEffect(() => {
    const body = marksBody.current
    const previous = previousLayout.current
    if (!body || body.closest('[hidden]')) {
      previousLayout.current = null
      return
    }

    const rows = Array.from(body.rows)
    const positions = new Map(rows.map(row => [row.id, row.offsetTop]))
    previousLayout.current = { testId: test.id, rows: positions }
    const previousOrder = previous ? Array.from(previous.rows.keys()) : []
    // Only animate a reorder of the same rows. Searching or filtering is immediate.
    if (!previous || previous.testId !== test.id || previous.rows.size !== rows.length ||
      rows.some(row => !previous.rows.has(row.id)) ||
      rows.every((row, index) => row.id === previousOrder[index]) ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    for (const row of rows) {
      const distance = previous.rows.get(row.id)! - positions.get(row.id)!
      if (distance === 0) continue
      row.getAnimations().find(animation => animation.id === 'marks-row-reorder')?.cancel()
      row.animate([{ transform: `translateY(${distance}px)` }, { transform: 'none' }], {
        id: 'marks-row-reorder',
        duration: 260,
        easing: 'cubic-bezier(0.2, 0, 0, 1)',
      })
    }
  })
  return (
    <div className="tc-page tc-review-page mx-auto">
      <header className="page-heading">
        <div className="heading-row">
          <div className="min-w-0">
            <WorkspaceHeading className="tc-review-title" title={test.title} />
            <div className="tc-review-details">
              <div className="tc-review-identity"><span className="tc-review-subject"><SubjectLabel subject={test.subject} /></span>
              {className && <span className="tc-review-class">{className}</span>}</div>
              <div className="tc-review-facts">
              {test.published_at && (
                <time dateTime={test.published_at}>Assigned {dateLabel(test.published_at)}</time>
              )}
              <span>{test.max_marks} marks</span></div>
            </div>
          </div>
          <div className="tc-test-actions">
            <StudentLink test={test} />
            {reviewTab === 'marks' && <ResultExport data={data} tests={[test]} title={test.title} />}
          </div>
        </div>
      </header>
      <Tabs.Root value={reviewTab} className="tc-review-layout" onValueChange={value => {
        setReviewTab(value)
        if (value === 'answers') setOpenedKey(true)
      }}>
        <Tabs.List aria-label="Test details" className="class-record-tabs">
          <Tabs.Tab value="marks">Marks <Chip label={String(all.length)} /></Tabs.Tab>
          <Tabs.Tab value="questions">Questions <Chip label={String(test.questions.length)} /></Tabs.Tab>
          {test.questions.length > 0 && <Tabs.Tab value="answers">Answer key</Tabs.Tab>}
        </Tabs.List>
        <Tabs.Panel value="marks" keepMounted className="tc-review-main">
          <section className="tc-section" aria-labelledby="marks-heading">
            {conflict && <Notice error>{conflict}</Notice>}
            <Card className="tc-panel tc-review-list">
              <h2 id="marks-heading" tabIndex={-1} className="sr-only focus:not-sr-only">Student marks</h2>
              <div className="tc-mark-sheet">
                {bulk && <BulkMarks avatars={avatars} client={client} assignments={entries} roster={roster} test={test} refresh={refresh} onClose={closeBulk} />}
                {!bulk && (all.length > 0 || query || pendingOnly) && (
                  <div className="tc-review-tools">
                    {(all.length > 1 || query) && <div className="relative min-w-0 tc-mark-search">
                      <FieldLabel htmlFor="review-search" className="sr-only">
                        Search students
                      </FieldLabel>
                      <MagnifyingGlassIcon aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        className="pl-9"
                        id="review-search"
                        type="search"
                        placeholder="Search students"
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                      />
                    </div>}
                    {(pendingCount > 0 || pendingOnly) && (
                      <CheckOption checked={pendingOnly} onChange={setPendingOnly}>
                        Pending review ({pendingCount})
                      </CheckOption>
                    )}
                    <span role="status" className="sr-only">{visible.size} of {all.length} students</span>
                    {complete && visible.size > 0 && <Dot pose="cheer" compact />}
                    <div className="tc-mark-actions">
                      <div className="contents" ref={setActionSlot} />
                      {all.some(item => item.approved_marks === null && !item.absent_at) && (
                        <Button id="bulk-trigger" type="button" onClick={() => setBulk(true)}>Bulk entry</Button>
                      )}
                    </div>
                  </div>
                )}
                <Table hidden={bulk || !visible.size} aria-labelledby="marks-heading">
                  <TableHeader className="sr-only">
                    <TableRow>
                      <TableHead>Student</TableHead>
                      <TableHead>Marks and actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody ref={marksBody}>
                    {entries.map((assignment) => (
                      <ReviewRow
                        key={`${assignment.student_id}/${assignment.absent_at}`}
                        visible={visible.has(assignment)}
                        assignment={assignment}
                        student={roster.get(assignment.student_id)}
                        avatar={avatars.get(assignment.student_id)}
                        test={test}
                        client={client}
                        refresh={refresh}
                        reportConflict={setConflict}
                      />
                    ))}
                  </TableBody>
                </Table>
                {!bulk && !visible.size && (
                  <Empty
                    pose={query ? 'search' : pendingOnly ? 'sleep' : 'peek'}
                    title={
                      query
                        ? 'No matching students'
                        : pendingOnly
                          ? 'No marks to review'
                          : 'No students assigned'
                    }
                    description={
                      query
                        ? 'Try another name or clear your search.'
                        : pendingOnly
                          ? 'Submitted marks that still need approval will appear here.'
                          : 'Students assigned to this test will appear here.'
                    }
                    action={(query || pendingOnly) && (
                      <Button variant="outline" onClick={() => {
                        setSearch('')
                        setPendingOnly(false)
                        document.getElementById('review-search')?.focus()
                      }}>Clear filters</Button>
                    )}
                  />
                )}
              </div>
            </Card>
          </section>
          <GroupMarks actionSlot={actionSlot} key={test.id} client={client} test={test} assignments={all} avatars={avatars} roster={roster} refresh={refresh} />
        </Tabs.Panel>
        <Tabs.Panel value="questions" keepMounted className="tc-review-paper">
          <QuestionPaper test={test} headingId="review-questions-heading" />
        </Tabs.Panel>
        {test.questions.length > 0 && (
          <Tabs.Panel value="answers" keepMounted className="min-w-0">
            {openedKey && <AnswerKey key={test.id + JSON.stringify(test.questions)} testId={test.id} client={client} questions={test.questions.map(q => q.text)} />}
          </Tabs.Panel>
        )}
      </Tabs.Root>
    </div>
  )
}
