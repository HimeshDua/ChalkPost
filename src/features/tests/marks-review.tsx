import { Mascot } from '../../components/mascots'
import { BulkMarks } from './bulk-marks'
import { ResultExport } from './result-export'
import { studentPath } from '../classes/student-record'
import { Dot } from '../../components/dot'
import { MarksInput } from './marks-input'
import { AnswerKey } from '../ai/answer-key'
import { QuestionPaper } from './question-paper'
import { Tooltip, TooltipContent, TooltipTrigger } from '../../components/ui/tooltip'
import { CheckIcon, CircleNotchIcon, MagnifyingGlassIcon, UserMinusIcon, ArrowCounterClockwiseIcon } from '@phosphor-icons/react'
import { useWorkspaceToast } from '../../components/workspace-notifications'
import { GroupMarks } from './group-marks'
import { sharedLabel } from '../../domain/classroom'
import { useState } from 'react'
import type { FormEvent } from 'react'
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
import { marksSchema } from './validation'
import './teacher.css'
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
  const [marks, setMarks] = useState(
    assignment.submitted_marks?.toString() ?? '',
  )
  const [busy, setBusy] = useState<'marks' | 'absence' | null>(null)
  const [error, setError] = useState('')
  const [marksError, setMarksError] = useState('')
  const approved = assignment.approved_marks
  const absent = assignment.absent_at !== null
  const name = student?.display_name ?? 'Student'
  async function record(
    kind: 'marks' | 'absence',
    action: () => Promise<void>,
  ) {
    if (busy) return
    setBusy(kind)
    setError('')
    reportConflict('')
    const notification = toast.loading(kind === 'absence' ? 'Updating attendance…' : 'Saving marks…')
    const heading = document.getElementById('marks-heading')
    const list = heading?.closest('section')
    const rows = Array.from(
      list?.querySelectorAll('.tc-review-action-cell') ?? [],
    )
    const index = rows.findIndex((row) => row.contains(document.activeElement))
    try {
      await action()
      toast.success(kind === 'absence' ? 'Attendance updated.' : 'Marks saved.', { id: notification })
      await refresh()
    } catch (cause) {
      toast.error(
        needsAssignmentRefresh(cause) ? 'This student’s marks changed. Review the latest details.' : kind === 'absence' ? 'Attendance wasn’t updated. Try again.' : 'Marks weren’t saved. Try again.',
        { id: notification },
      )
      if (needsAssignmentRefresh(cause)) {
        reportConflict(errorMessage(cause))
        await refresh()
      } else setError(errorMessage(cause))
    } finally {
      setBusy(null)
      if (index >= 0)
        requestAnimationFrame(() => {
          if (!heading?.isConnected || document.activeElement !== document.body)
            return
          const cells = Array.from(
            list?.querySelectorAll('.tc-review-action-cell') ?? [],
          )
          const next = cells
            .slice(index)
            .concat(cells.slice(0, index))
            .map((cell) =>
              cell.querySelector<HTMLElement>('input:enabled, button:enabled'),
            )
            .find(Boolean)
          ;(next ?? heading).focus()
        })
    }
  }
  function approve(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const parsed = marksSchema(test.max_marks).safeParse(marks)
    setMarksError(
      parsed.success
        ? ''
        : (parsed.error.issues[0]?.message ?? 'Enter valid marks.'),
    )
    if (!parsed.success) {
      event.currentTarget.querySelector<HTMLInputElement>('input')?.focus()
      return
    }
    void record('marks', () => approveMarks(client, assignment, parsed.data))
  }
  function validateMarks(value: string) {
    const parsed = marksSchema(test.max_marks).safeParse(value)
    setMarksError(
      parsed.success
        ? ''
        : (parsed.error.issues[0]?.message ?? 'Enter valid marks.'),
    )
  }
  function changeAbsence() {
    void record('absence', () =>
      setAssignmentAbsence(client, assignment, !absent),
    )
  }
  // Keep edits and pending saves attached to the submission while filters hide it.
  if (!visible) return null
  const identity = (
    <div className="flex min-w-0 items-center gap-3 [&>svg]:shrink-0">
      <Mascot variant={avatar} size={32} />
      <div className="grid min-w-0 justify-items-start gap-1 wrap-anywhere">
        <strong className="text-sm font-semibold">{name}</strong>
        <Status label={marksStatus(assignment)} />
        {assignment.group_label && <small>{sharedLabel(assignment)}</small>}
        {assignment.submitted_marks !== null && !absent && ((approved === null && !marks.trim()) || Number(approved ?? marks) !== assignment.submitted_marks) && (
          <small>Submitted {assignment.submitted_marks} / {test.max_marks}</small>
        )}
      </div>
    </div>
  )
  return (
    <TableRow className="tc-review-row">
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
            <strong>
              {approved} / {test.max_marks}
            </strong>
            <small>Grade {gradeResult(approved, test.max_marks).grade}</small>
          </div>
        ) : absent ? (
          <Button
            variant="outline"
            type="button"
            disabled={busy !== null}
            onClick={changeAbsence}
            aria-label={`Undo absence for ${name}`}
          >
            <ArrowCounterClockwiseIcon aria-hidden />
            {busy === 'absence' ? 'Restoring…' : 'Undo absence'}
          </Button>
        ) : (
          <form className="tc-marks-form" onSubmit={approve} noValidate aria-busy={busy !== null}>
            <Field data-invalid={Boolean(marksError)}>
              <FieldLabel className="sr-only" htmlFor={`marks-${assignment.student_id}`}>
                Marks for {name} out of {test.max_marks}, up to two decimal places
              </FieldLabel>
              <div className="tc-score-input">
                <MarksInput
                  id={`marks-${assignment.student_id}`}
                  aria-invalid={Boolean(marksError)}
                  aria-describedby={marksError ? `marks-error-${assignment.student_id}` : undefined}
                  type="text"
                  maxLength={32}
                  required
                  value={marks}
                  placeholder="?"
                  onChange={(event) => {
                    const value = event.target.value
                    setMarks(value)
                    setError('')
                    if (marksError) validateMarks(value)
                  }}
                  onBlur={(event) => {
                    if (event.target.value.trim()) validateMarks(event.target.value)
                  }}
                  disabled={busy !== null}
                />
                <label aria-hidden="true" htmlFor={`marks-${assignment.student_id}`}>/ {test.max_marks}</label>
              </div>
            </Field>
            <Button type="submit" size="sm" disabled={busy !== null}>
              {busy === 'marks' ? <CircleNotchIcon className="motion-safe:animate-spin" aria-hidden /> : <CheckIcon aria-hidden />}
              {busy === 'marks' ? 'Saving…' : assignment.submitted_marks === null ? 'Save' : 'Approve'}
            </Button>
            <Tooltip>
              <TooltipTrigger
                render={<Button variant="outline" type="button" />}
                disabled={busy !== null}
                onClick={changeAbsence}
                aria-label={`Mark ${name} absent`}
                className="tc-absence"
              >
                {busy === 'absence' ? <CircleNotchIcon className="motion-safe:animate-spin" aria-hidden /> : <UserMinusIcon aria-hidden />}
                <span>Absent</span>
              </TooltipTrigger>
              <TooltipContent>Mark absent</TooltipContent>
            </Tooltip>
            {marksError && (
              <FieldError className="col-span-full text-left text-xs" id={`marks-error-${assignment.student_id}`}>
                {marksError}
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
  const [bulk, setBulk] = useState(false)
  const all = data.assignments.filter(
    (assignment) => assignment.test_id === test.id,
  )
  const roster = new Map(
    data.memberships
      .filter((member) => member.class_id === test.class_id)
      .map((member) => [member.user_id, member]),
  )
  const avatars = new Map(data.profiles.map(profile => [profile.user_id, profile.avatar_key]))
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
    (roster.get(first.student_id)?.display_name ?? '').localeCompare(
      roster.get(second.student_id)?.display_name ?? '',
    ),
  )
  return (
    <div className="tc-page tc-review-page mx-auto">
      <header className="page-heading">
        <div className="heading-row">
          <div className="min-w-0">
            <h1 className="tc-review-title">{test.title}</h1>
            <div className="tc-review-details">
              <span className="tc-review-subject">{test.subject}</span>
              {test.published_at && (
                <time dateTime={test.published_at}>Assigned {dateLabel(test.published_at)}</time>
              )}
              <span>{test.max_marks} total marks</span>
            </div>
          </div>
          <div className="tc-test-actions">
            <StudentLink testId={test.id} />
            <ResultExport data={data} tests={[test]} title={test.title} />
          </div>
        </div>
      </header>
      <div className="tc-review-layout">
        <div className="tc-review-main">
          <section className="tc-section" aria-labelledby="marks-heading">
            {conflict && <Notice error>{conflict}</Notice>}
            <Card className="tc-panel tc-review-list">
              <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                <h2 id="marks-heading" tabIndex={-1} className="flex items-center gap-2">
                  Student marks
                  {complete && visible.size > 0 && <Dot pose="cheer" compact />}
                </h2>
                {all.length > 1 && (
                  <span role="status" className="text-xs text-muted-foreground">
                    {visible.size !== all.length && `${visible.size} of `}{all.length} students
                  </span>
                )}
              </div>
              {!bulk && all.some(item => item.approved_marks === null && !item.absent_at) && (
                <div className="px-3 pb-3"><Button type="button" variant="outline" onClick={() => setBulk(true)}>Enter marks in bulk</Button></div>
              )}
              {bulk && <BulkMarks client={client} assignments={entries} roster={roster} test={test} refresh={refresh} onClose={() => setBulk(false)} />}
              {!bulk && (all.length > 1 || query || pendingOnly) && (
                <div className="tc-review-tools">
                  <div className="relative min-w-0">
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
                  </div>
                  <CheckOption checked={pendingOnly} onChange={setPendingOnly}>
                    Pending review only
                  </CheckOption>
                </div>
              )}
              <Table hidden={bulk || !visible.size} aria-labelledby="marks-heading">
                <TableHeader className="sr-only">
                  <TableRow>
                    <TableHead>Student</TableHead>
                    <TableHead>Marks and actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {entries.map((assignment) => (
                    <ReviewRow
                      key={`${assignment.student_id}/${assignment.submitted_at}/${assignment.absent_at}`}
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
            </Card>
          </section>
          <GroupMarks key={test.id} client={client} test={test} assignments={all} roster={roster} refresh={refresh} />
        </div>
        <div className="grid min-w-0 content-start gap-3">
          <QuestionPaper test={test} headingId="review-questions-heading" showAssignedDate={false} />
          <AnswerKey key={test.id} client={client} questions={test.questions.map(q => q.text)} />
        </div>
      </div>
    </div>
  )
}
