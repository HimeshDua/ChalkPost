import { MarksInput } from './marks-input'
import { studentDashboard } from './student-dashboard'
import { StudentOverview } from './student-overview'
import { QuestionPaper } from './question-paper'
import { Dot } from '../../components/dot'
import { useWorkspaceToast } from '../../components/workspace-notifications'
import { sharedLabel } from '../../domain/classroom'
import { studentTestPath } from './test-link'
import { marksSchema } from './validation'
import { useState } from 'react'
import type { FormEvent } from 'react'
import {
  errorMessage,
  needsAssignmentRefresh,
  submitMarks,
} from '../../data/backend'
import type { Backend } from '../../data/backend'
import { Button } from '../../components/ui/button'
import {
  Field,
  FieldGroup,
  FieldLabel,
  FieldDescription,
  FieldError,
} from '../../components/ui/field'
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
} from '../../components/ui/card'
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
} from '../../components/ui/empty'
import { Progress } from '../../components/ui/progress'
import { ToggleGroup, ToggleGroupItem } from '../../components/ui/toggle-group'
import { gradeResult, marksStatus } from '../../domain/classroom'
import type { Assignment, ClassroomData, Test } from '../../domain/classroom'
import { ChevronRight, ClipboardList } from '../../components/icons'
import { matchesAssignment } from './filters'
import type { StudentView } from './filters'
import { Notice, PageHeader, Status } from '../../components/classroom'
import '../../styles/people.css'
import './student.css'

const views = [
  {
    id: 'all',
    label: 'All tests',
    emptyTitle: 'No assigned tests',
    emptyDescription: 'Your teacher’s assigned tests will appear here.',
  },
  {
    id: 'open',
    label: 'Awaiting marks',
    emptyTitle: 'No marks to submit',
    emptyDescription: 'Tests that need your marks will appear here.',
  },
  {
    id: 'pending',
    label: 'In review',
    emptyTitle: 'No marks in review',
    emptyDescription:
      'Marks waiting for your teacher’s approval will appear here.',
  },
  {
    id: 'results',
    label: 'Results',
    emptyTitle: 'No approved results',
    emptyDescription:
      'Your results will appear here after your teacher approves your marks.',
  },
] satisfies {
  id: StudentView
  label: string
  emptyTitle: string
  emptyDescription: string
}[]

export function StudentTests({
  data,
  studentId,
}: {
  data: ClassroomData
  studentId: string
}) {
  const [view, setView] = useState(views[0])
  const dashboard = studentDashboard(data, studentId)
  const { assigned } = dashboard
  const tests = assigned.filter(({ assignment }) =>
    matchesAssignment(assignment, view.id),
  )
  const counts = {
    open: assigned.filter(({ assignment }) =>
      matchesAssignment(assignment, 'open'),
    ).length,
    pending: assigned.filter(({ assignment }) =>
      matchesAssignment(assignment, 'pending'),
    ).length,
    results: assigned.filter(({ assignment }) =>
      matchesAssignment(assignment, 'results'),
    ).length,
  }

  return (
    <div className="people-page student-workspace">
      <PageHeader
        title="My dashboard"
        description="Find your assigned tests, submit marks and follow your progress."
      />
      <dl className="people-metrics metric-strip" aria-label="Test activity">
        <div>
          <dt>Awaiting marks</dt>
          <dd>{counts.open}</dd>
        </div>
        <div>
          <dt>In review</dt>
          <dd>{counts.pending}</dd>
        </div>
        <div>
          <dt>Approved results</dt>
          <dd>{counts.results}</dd>
        </div>
      </dl>
      <Card
        className="people-panel"
        role="region"
        aria-labelledby="my-tests-heading"
      >
        <CardHeader className="people-panel-header">
          <CardTitle role="heading" aria-level={2} id="my-tests-heading">
            Assigned tests
          </CardTitle>
          <p>
            {assigned.length} {assigned.length === 1 ? 'test' : 'tests'}
          </p>
        </CardHeader>
        <ToggleGroup
          className="people-view-switch"
          variant="outline"
          value={[view.id]}
          onValueChange={(values) => {
            const option = views.find((item) => item.id === values[0])
            if (option) setView(option)
          }}
          aria-label="Filter your tests"
        >
          {views.map((option) => (
            <ToggleGroupItem
              key={option.id}
              value={option.id}
              className="people-view-button"
            >
              {option.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {tests.length ? (
          <>
            <div
              className="people-test-columns people-list-labels"
              aria-hidden="true"
            >
              <span>Test</span>
              <span>Status</span>
              <span />
            </div>
            <ul className="people-test-list">
              {tests.map(({ test, assignment }) => {
                const result =
                  assignment.approved_marks === null
                    ? null
                    : gradeResult(assignment.approved_marks, test.max_marks)
                return (
                  <li key={test.id}>
                    <a
                      className="people-test-columns people-test-row"
                      href={'#' + studentTestPath(test.id)}
                    >
                      <span className="people-class-name">
                        <span className="people-resource-icon">
                          <ClipboardList size={18} />
                        </span>
                        <span className="people-test-name">
                          <strong>{test.title}</strong>
                          {assignment.group_label && <span>{sharedLabel(assignment)}</span>}
                          <span>
                            {test.subject} · {test.max_marks} marks
                            {result ? ` · Grade ${result.grade}` : ''}
                          </span>
                        </span>
                      </span>
                      <Status label={marksStatus(assignment)} />
                      <span className="people-test-link">
                        {result ? 'View result' : 'View test'}
                        <ChevronRight size={17} />
                      </span>
                    </a>
                  </li>
                )
              })}
            </ul>
          </>
        ) : (
          <Empty role="status">
            <EmptyHeader>
              <Dot pose={
                view.id === 'open' && counts.results > 0 && !counts.pending ? 'cheer'
                  : view.id === 'results' && counts.pending ? 'wait'
                  : 'sleep'
              } />
              <EmptyTitle>{view.emptyTitle}</EmptyTitle>
              <EmptyDescription>{view.emptyDescription}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </Card>
      <StudentOverview dashboard={dashboard} studentId={studentId} />
    </div>
  )
}

export function StudentTest({
  client,
  test,
  assignment,
  refresh,
}: {
  client: Backend
  test: Test
  assignment: Assignment
  refresh: () => Promise<boolean>
}) {
  const toast = useWorkspaceToast()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [marksError, setMarksError] = useState('')
  const status = marksStatus(assignment)
  const approved = assignment.approved_marks
  const result =
    approved === null ? null : gradeResult(approved, test.max_marks)

  function validateMarks(value: string) {
    const parsed = marksSchema(test.max_marks).safeParse(value)
    setMarksError(
      parsed.success
        ? ''
        : (parsed.error.issues[0]?.message ?? 'Enter valid marks.'),
    )
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const parsed = marksSchema(test.max_marks).safeParse(
      new FormData(event.currentTarget).get('marks'),
    )
    setMarksError(
      parsed.success
        ? ''
        : (parsed.error.issues[0]?.message ?? 'Enter valid marks.'),
    )
    if (!parsed.success) {
      event.currentTarget.querySelector<HTMLInputElement>('input')?.focus()
      return
    }
    setBusy(true)
    setError('')
    const notification = toast.loading('Submitting marks…')
    try {
      await submitMarks(client, test.id, parsed.data)
      toast.success('Marks submitted for teacher approval.', { id: notification })
      await refresh()
    } catch (cause) {
      toast.error(needsAssignmentRefresh(cause) ? 'This test changed. Review the latest details.' : 'Marks weren’t submitted. Try again.', { id: notification })
      setError(errorMessage(cause))
      if (needsAssignmentRefresh(cause)) await refresh()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="people-page student-workspace student-detail">
      <PageHeader
        title={test.title}
        description={`${test.subject} · ${test.max_marks} total marks`}
        action={<Status label={status} />}
      />
      <div
        className="people-test-detail"
        data-reviewed={result !== null || status === 'Absent'}
      >
        <QuestionPaper test={test} headingId="student-questions-heading" />
        <Card
          className="people-panel people-marks-panel"
          role="region"
          aria-labelledby="your-marks-heading"
        >
          <CardHeader className="people-panel-header">
            <CardTitle className="dot-row" role="heading" aria-level={2} id="your-marks-heading">
              {result
                ? 'Your result'
                : status === 'Absent'
                  ? 'Attendance'
                  : assignment.submitted_marks !== null ? 'In review' : 'Submit your marks'}
              {result && <Dot pose={result.grade === 'U' ? 'think' : 'cheer'} compact />}
              {status === 'Awaiting marks' && <Dot pose="peek" compact />}
              {!result && status !== 'Absent' && assignment.submitted_marks !== null && (
                <Dot pose="wait" compact />
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="people-marks-body">
            {error && <Notice error>{error}</Notice>}
            {result ? (
              <>
                {assignment.group_label && <p>{sharedLabel(assignment)} · Shared score</p>}
                <dl className="people-result">
                  <div>
                    <dt>Final marks</dt>
                    <dd>
                      {approved}
                      <small> / {test.max_marks}</small>
                    </dd>
                  </div>
                  <div>
                    <dt>Grade</dt>
                    <dd>{result.grade}</dd>
                  </div>
                </dl>
                <div className="people-score">
                  <div className="student-score-label"><span>Percentage score</span><strong>{result.percentage}%</strong></div>
                  <Progress
                    value={result.percentage}
                    max={100}
                    aria-label="Percentage score"
                  />
                </div>
                {assignment.submitted_marks !== null &&
                  assignment.submitted_marks !== approved && (
                    <p>
                      Your teacher adjusted your submitted mark of{' '}
                      {assignment.submitted_marks}.
                    </p>
                  )}
              </>
            ) : status === 'Absent' ? (
              <div className="student-attendance">
                <span className="people-resource-icon"><ClipboardList size={20} /></span>
                <strong>Marked absent</strong>
                <p>Your teacher marked you absent for this test. Contact your teacher if this needs to change.</p>
              </div>
            ) : (
              <form
                className="people-marks-form"
                key={assignment.submitted_at ?? 'no-submission'}
                onSubmit={submit}
                noValidate
              >
                {assignment.submitted_marks !== null && (
                  <div className="student-submitted">
                    <span>Your submitted marks</span>
                    <strong>{assignment.submitted_marks}<small> / {test.max_marks}</small></strong>
                    <p>Your teacher has yet to review them.</p>
                  </div>
                )}
                <FieldGroup>
                  <Field data-invalid={Boolean(marksError)}>
                    <FieldLabel htmlFor="student-marks">
                      Marks out of {test.max_marks}
                    </FieldLabel>
                    <MarksInput
                      id="student-marks"
                      aria-invalid={Boolean(marksError)}
                      aria-describedby={`student-marks-hint${marksError ? ' student-marks-error' : ''}`}
                      name="marks"
                      type="text"
                      maxLength={32}
                      required
                      onChange={(event) => {
                        validateMarks(event.target.value)
                      }}
                      onBlur={(event) => validateMarks(event.target.value)}
                      defaultValue={
                        assignment.submitted_marks?.toString() ?? ''
                      }
                      disabled={busy}
                    />
                    <FieldDescription id="student-marks-hint">
                      Enter 0–{test.max_marks} marks, using up to two decimal
                      places.
                    </FieldDescription>
                    {marksError && (
                      <FieldError id="student-marks-error">
                        {marksError}
                      </FieldError>
                    )}
                  </Field>
                </FieldGroup>
                <p>
                  You can update your marks until your teacher approves them.
                </p>
                <div className="student-form-actions"><Button className="w-full" type="submit" disabled={busy}>
                  {busy
                    ? 'Submitting…'
                    : assignment.submitted_marks === null
                      ? 'Submit marks'
                      : 'Update marks'}
                </Button></div>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

