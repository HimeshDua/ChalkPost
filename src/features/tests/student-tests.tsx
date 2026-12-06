import { StatCard } from '../classes/class-performance'
import { TestRing, ResultStages, ResultProgress } from './test-stats'
import { SubjectIcon, SubjectLabel } from '../../components/subject-icon'
import { Chip, GradeChip } from '../../components/ui/chip'
import { MarksInput } from './marks-input'
import type { studentDashboard } from './student-dashboard'
import { QuestionPaper } from './question-paper'
import { Dot } from '../../components/dot'
import { useWorkspaceToast } from '../../components/workspace-notifications'
import { dateLabel, sharedLabel } from '../../domain/classroom'
import { studentTestPath } from './test-link'
import { marksValidator } from './validation'
import { useRef, useState } from 'react'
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
  FieldLabel,
  FieldDescription,
  FieldError,
} from '../../components/ui/field'
import {
  Card,
  CardContent,
} from '../../components/ui/card'
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
} from '../../components/ui/empty'
import { Tabs } from '@base-ui/react/tabs'
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/csr/MagnifyingGlass'
import { Input } from '../../components/ui/input'
import '../classes/class-roster-table.css'
import { gradeResult, marksStatus } from '../../domain/classroom'
import type { Assignment, Test } from '../../domain/classroom'
import { ChevronRight } from '../../components/icons'
import { filterStudentTests, matchesAssignment } from './filters'
import type { StudentView } from './filters'
import { Notice, PageHeader, SelectField, Status } from '../../components/classroom'
import '../../styles/people.css'
import './student.css'
import './student-detail.css'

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

export function StudentTests({ assigned }: Pick<ReturnType<typeof studentDashboard>, 'assigned'>) {
  const [view, setView] = useState(views[0])
  const [search, setSearch] = useState('')
  const [subject, setSubject] = useState('')
  const searchInput = useRef<HTMLInputElement>(null)
  const reviewTab = useRef<HTMLButtonElement>(null)
  const subjects = [...new Set(assigned.map(({ test }) => test.subject))].sort()
  const activeSubject = subjects.includes(subject) ? subject : ''
  const matching = filterStudentTests(assigned, activeSubject, search)
  const tests = matching.filter(({ assignment }) => matchesAssignment(assignment, view.id))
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

  const recorded = counts.pending + counts.results
  const total = counts.open + recorded
  const absent = assigned.length - total

  function showPending() {
    const pending = views.find(option => option.id === 'pending')
    if (pending) setView(pending)
    setSearch('')
    setSubject('')
    reviewTab.current?.focus()
  }

  return (
    <div className="people-page student-workspace">
      <h1 className="sr-only">My tests</h1>
      {total > 0 && (
        <section className="class-stats mb-4" aria-label="Test activity">
          <div className="class-stats-grid">
            <StatCard title="Awaiting marks" value={<>{counts.open}<small> of {total}</small></>}
              detail={<p>Amber shows tests that still need marks. Green shows tests with submitted or approved marks.
                {absent > 0 && ' Tests marked absent are excluded from these cards.'}</p>}>
              <TestRing value={recorded} total={total} />
            </StatCard>
            <StatCard title="In review" value={counts.pending ? (
              <button type="button" className="text-link underline-offset-4 hover:underline"
                aria-label={`Show tests in review (${counts.pending})`} onClick={showPending}>
                {counts.pending}
              </button>
            ) : 0} detail={<p>Your teacher checks submitted marks before approving them. From left to right,
              the bars show {counts.open} awaiting marks, {counts.pending} in review and {counts.results} approved.</p>}>
              <ResultStages open={counts.open} pending={counts.pending} reviewed={counts.results} />
            </StatCard>
            <StatCard title="Approved results" value={<>{counts.results}<small> of {total}</small></>}
              detail={<p>Only approved marks count towards your overall grade. Tests marked absent are excluded.</p>}>
              <ResultProgress label="Approved results" value={counts.results} total={total} />
            </StatCard>
          </div>
        </section>
      )}
      <Tabs.Root value={view.id} onValueChange={id => {
        const next = views.find(option => option.id === id)
        if (next) setView(next)
      }} render={<Card className="class-records student-records" />}>
        <Tabs.List className="class-record-tabs" aria-label="Filter your tests">
          {views.map(option => (
            <Tabs.Tab key={option.id} value={option.id} ref={option.id === 'pending' ? reviewTab : undefined}>
              {option.id === 'open' ? <span>Awaiting<span className="student-tab-tail"> marks</span></span> : option.label}
              <Chip label={String(matching.filter(({ assignment }) => matchesAssignment(assignment, option.id)).length)} />
            </Tabs.Tab>
          ))}
        </Tabs.List>
        {assigned.length > 0 && (
          <div className="class-record-tools">
            <label className="people-search">
              <MagnifyingGlassIcon aria-hidden="true" />
              <Input ref={searchInput} type="search" placeholder="Search tests"
                aria-label="Search tests by title, subject or group" value={search}
                onChange={event => setSearch(event.target.value)} />
            </label>
            {subjects.length > 1 && (
              <SelectField label="Filter by subject" hideLabel className="student-subject-filter"
                value={activeSubject} onChange={setSubject}
                options={[{ id: '', name: 'All subjects' }, ...subjects.map(name => ({
                  id: name, name, icon: <SubjectIcon subject={name} size={16} />,
                }))]} />
            )}
          </div>
        )}
        <Tabs.Panel key={view.id} value={view.id}>
          {tests.length ? (
            <div className="class-roster">
              <table role="table" className="class-roster-table student-test-table" aria-label="Assigned tests">
                <colgroup>
                  <col />
                  <col className="class-roster-grade-column" />
                  <col className="class-roster-metric-column" />
                  <col className="class-roster-grade-column" />
                  <col className="class-roster-action-column" />
                </colgroup>
                <thead role="rowgroup">
                  <tr role="row">
                    <th role="columnheader" scope="col">Test</th>
                    <th role="columnheader" scope="col" className="class-roster-grade">Grade</th>
                    <th role="columnheader" scope="col" className="class-roster-count">Marks</th>
                    <th role="columnheader" scope="col" className="class-roster-count">Status</th>
                    <th role="columnheader" scope="col" aria-label="Open test" />
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {tests.map(({ test, assignment }) => {
                    const marks = assignment.absent_at ? null : assignment.approved_marks ?? assignment.submitted_marks
                    const result = !assignment.absent_at && assignment.approved_marks !== null
                      ? gradeResult(assignment.approved_marks, test.max_marks) : null
                    return (
                      <tr role="row" key={test.id} className="class-roster-row" data-graded={!!result}>
                        <th role="rowheader" scope="row" className="class-roster-student">
                          <a className="class-roster-profile" href={'#' + studentTestPath(test.id)}>
                            <SubjectIcon subject={test.subject} size={32} className="shrink-0" />
                            <span className="class-roster-identity">
                              <strong>{test.title}</strong>
                              <span className="class-roster-login">
                                {test.subject}{marks === null && ` · ${test.max_marks} marks`}
                                {marks !== null && <span className="student-mobile-marks"><span> · </span>{marks} / {test.max_marks} marks</span>}
                                {assignment.group_label && <span className="student-group"><span> · </span>{sharedLabel(assignment)}</span>}
                              </span>
                            </span>
                          </a>
                        </th>
                        <td role="cell" className="class-roster-grade">
                          {result && <GradeChip grade={result.grade} label={result.grade + ' · ' + result.percentage + '%'} />}
                        </td>
                        <td role="cell" className="class-roster-count">
                          {marks !== null && <>
                            <span className="roster-count-label">Marks </span>
                            {marks} <span className="text-muted-foreground">/ {test.max_marks}</span>
                          </>}
                        </td>
                        <td role="cell" className="class-roster-count"><Status label={marksStatus(assignment)} /></td>
                        <td role="cell" className="text-muted-foreground"><ChevronRight size={16} aria-hidden="true" /></td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ) : assigned.length && (search.trim() || activeSubject) ? (
            <div className="class-record-empty">
              <p role="status">No matching tests in this tab.</p>
              <Button variant="outline" onClick={() => {
                setSearch('')
                setSubject('')
                searchInput.current?.focus()
              }}>Clear filters</Button>
            </div>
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
        </Tabs.Panel>
      </Tabs.Root>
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
    status === 'Absent' || approved === null ? null : gradeResult(approved, test.max_marks)

  const validateMarks = marksValidator(test.max_marks, setMarksError)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const parsed = validateMarks(
      new FormData(event.currentTarget).get('marks'),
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
        description={
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <SubjectLabel subject={test.subject} />
            {test.published_at && <time dateTime={test.published_at}>Assigned {dateLabel(test.published_at)}</time>}
            {!result && <span>{test.max_marks} marks</span>}
            {assignment.group_label && <span>{sharedLabel(assignment)}</span>}
          </span>
        }
      />
      <div className="student-detail-content">
        {result ? (
          <section className="class-stats student-detail-result" aria-label="Your approved result">
            <div className="student-detail-state-heading">
              <h2>Your result</h2>
              <Status label={status} />
            </div>
            <div className="class-stats-grid">
              <StatCard title="Final marks" value={<>{approved}<small> / {test.max_marks}</small></>}
                detail={<p>Your teacher has approved these marks.</p>}>
                <ResultProgress label="Marks earned" value={approved ?? 0} total={test.max_marks} />
              </StatCard>
              <StatCard title="Percentage" value={result.percentage + '%'}
                detail={<p>Your approved marks divided by {test.max_marks}, shown as a percentage.</p>} />
              <StatCard title="Grade" value={result.grade}
                detail={<p>Your grade is based on your approved percentage score.</p>} />
            </div>
            {assignment.submitted_marks !== null && assignment.submitted_marks !== approved && (
              <p className="student-detail-adjustment">
                Your teacher adjusted your submitted mark of {assignment.submitted_marks}.
              </p>
            )}
          </section>
        ) : (
          <Card
            className="student-detail-state gap-0"
            role="region"
            aria-labelledby="your-marks-heading"
          >
            <header>
              <h2 id="your-marks-heading">
                {status === 'Absent' ? 'Attendance' : 'Your marks'}
              </h2>
              <Status label={status} />
            </header>
            <CardContent className="student-detail-state-body">
              {error && <Notice error>{error}</Notice>}
              {status === 'Absent' ? (
                <div className="student-detail-attendance">
                  <p>Your teacher marked you absent for this test. Contact your teacher if this needs to change.</p>
                </div>
              ) : (
                <form
                  className="student-detail-marks-form"
                  key={assignment.submitted_at ?? 'no-submission'}
                  onSubmit={submit}
                  noValidate
                >
                  <Field data-invalid={Boolean(marksError)}>
                    <FieldLabel htmlFor="student-marks">
                      Marks out of {test.max_marks}
                    </FieldLabel>
                    <MarksInput
                      id="student-marks"
                      aria-invalid={Boolean(marksError)}
                      aria-describedby={`student-marks-hint${marksError ? ' student-marks-error' : ''}`}
                      name="marks"
                      enterKeyHint="done"
                      type="text"
                      maxLength={32}
                      required
                      onChange={(event) => {
                        setError('')
                        validateMarks(event.target.value)
                      }}
                      onBlur={(event) => validateMarks(event.target.value)}
                      defaultValue={
                        assignment.submitted_marks?.toString() ?? ''
                      }
                      disabled={busy}
                    />
                    <FieldDescription id="student-marks-hint">
                      {assignment.submitted_marks === null
                        ? 'You can edit your marks until your teacher approves them.'
                        : `You submitted ${assignment.submitted_marks} out of ${test.max_marks}. You can update this until approval.`}
                    </FieldDescription>
                    {marksError && (
                      <FieldError id="student-marks-error">
                        {marksError}
                      </FieldError>
                    )}
                  </Field>
                  <Button type="submit" disabled={busy}>
                    {busy
                      ? 'Submitting…'
                      : assignment.submitted_marks === null
                        ? 'Submit marks'
                        : 'Update marks'}
                  </Button>
                </form>
              )}
            </CardContent>
          </Card>
        )}
        <QuestionPaper test={test} headingId="student-questions-heading" />
      </div>
    </div>
  )
}

