import { StatCard } from '../classes/class-performance'
import { ApprovedResultsRing, TestRing, ResultStages, ResultProgress } from './test-stats'
import { nextTestActivity } from './student-activity'
import { ChevronRight } from '../../components/icons'
import { SubjectIcon, SubjectLabel } from '../../components/subject-icon'
import { Chip, GradeChip } from '../../components/ui/chip'
import { MarksInput } from './marks-input'
import type { studentDashboard } from './student-dashboard'
import { QuestionPaper } from './question-paper'
import { Dot } from '../../components/dot'
import { useWorkspaceToast } from '../../components/workspace-notifications'
import { feedbackForAction } from '../../lib/haptics'
import { dateLabel, sharedLabel } from '../../domain/classroom'
import { studentTestPath } from './test-link'
import { marksValidator } from './validation'
import { useId, useRef, useState } from 'react'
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
import { RecordTabs as Tabs } from '../../components/ui/record-tabs'
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/csr/MagnifyingGlass'
import { SlidersHorizontalIcon } from '@phosphor-icons/react/dist/csr/SlidersHorizontal'
import { Input } from '../../components/ui/input'
import { gradeResult, marksStatus } from '../../domain/classroom'
import type { Assignment, Test } from '../../domain/classroom'
import { AssignedTestList, studentTestRow } from './student-test-table'
import { filterStudentTests, matchesAssignment } from './filters'
import type { StudentView } from './filters'
import { Notice, PageHeader, SelectField, Status } from '../../components/classroom'
import '../../styles/people.css'
import './student.css'
import './student-detail.css'
import './my-tests-controls.css'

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
  const [filtersOpen, setFiltersOpen] = useState(false)
  const filtersId = useId()
  const searchInput = useRef<HTMLInputElement>(null)
  const tabRefs = useRef<Partial<Record<StudentView, HTMLElement | null>>>({})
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

  const activity = nextTestActivity(counts)
  const hasFilters = Boolean(search.trim() || activeSubject)
  function clearFilters() {
    setSearch('')
    setSubject('')
    searchInput.current?.focus()
  }
  function showView(id: StudentView) {
    const next = views.find(option => option.id === id)
    if (next) setView(next)
    setSearch('')
    setSubject('')
    tabRefs.current[id]?.focus()
  }

  return (
    <div className="people-page student-workspace">
      <h1 className="sr-only">My tests</h1>
      {total > 0 && (
        <section className="class-stats mb-4" aria-label="Test activity">
          {activity && (
            <Button variant="outline" className="my-tests-activity" data-view={activity.view}
              onClick={() => showView(activity.view)}>
              <span className="my-tests-activity-count">{activity.count}</span>
              <span className="my-tests-activity-copy"><strong>{activity.label}</strong><small>{activity.detail}</small></span>
              <ChevronRight size={16} aria-hidden />
              <span className="sr-only">Show matching tests</span>
            </Button>
          )}
          <div className="class-stats-grid">
            <StatCard title="Awaiting marks" value={<>{counts.open}<small> of {total}</small></>}
              detail={<p>Amber shows tests that still need marks. Green shows tests with submitted or approved marks.
                {absent > 0 && ' Tests marked absent are excluded from these cards.'}</p>}>
              <TestRing value={recorded} total={total} />
            </StatCard>
            <StatCard title="In review" value={counts.pending ? (
              <button type="button" className="text-link underline-offset-4 hover:underline"
                aria-label={`Show tests in review (${counts.pending})`} onClick={() => showView('pending')}>
                {counts.pending}
              </button>
            ) : 0} detail={<p>Your teacher checks submitted marks before approving them. From left to right,
              the bars show {counts.open} awaiting marks, {counts.pending} in review and {counts.results} approved.</p>}>
              <ResultStages open={counts.open} pending={counts.pending} reviewed={counts.results} />
            </StatCard>
            <StatCard title="Approved results" value={<>{counts.results}<small> of {total}</small></>}
              detail={<p>Only approved marks count towards your overall grade. Tests marked absent are excluded.</p>}>
              <ApprovedResultsRing value={counts.results} total={total} />
            </StatCard>
          </div>
        </section>
      )}
      <Tabs.Root value={view.id} onValueChange={id => {
        const next = views.find(option => option.id === id)
        if (next) setView(next)
      }} variant="student" data-my-tests-controls>
        <Tabs.List aria-label="Filter your tests">
          {views.map(option => (
            <Tabs.Tab key={option.id} value={option.id} ref={node => { tabRefs.current[option.id] = node }}>
              <span className="my-tests-tab-desktop">{option.id === 'open' ? <span>Awaiting<span className="student-tab-tail"> marks</span></span> : option.label}</span>
              <span className="my-tests-tab-mobile">{option.id === 'all' ? 'All' : option.id === 'open' ? 'Awaiting' : option.label}</span>
              <Chip label={String(matching.filter(({ assignment }) => matchesAssignment(assignment, option.id)).length)} />
            </Tabs.Tab>
          ))}
        </Tabs.List>
        {assigned.length > 0 && (
          <div className="class-record-tools my-tests-tools">
            <label className="people-search">
              <MagnifyingGlassIcon aria-hidden="true" />
              <Input ref={searchInput} type="search" placeholder="Search tests"
                aria-label="Search tests by title, subject or group" value={search}
                onChange={event => setSearch(event.target.value)} />
            </label>
            {subjects.length > 1 && (
              <Button type="button" variant="outline" className="my-tests-filter-toggle"
                aria-expanded={filtersOpen} aria-controls={filtersId}
                onClick={() => setFiltersOpen(open => !open)}>
                <SlidersHorizontalIcon aria-hidden="true" />Filters{activeSubject && ' (1)'}
              </Button>
            )}
            {hasFilters && tests.length > 0 && (
              <Button type="button" variant="ghost" className="my-tests-clear" onClick={clearFilters}>Clear filters</Button>
            )}
            {subjects.length > 1 && (
              <div id={filtersId} className="my-tests-subject" data-open={filtersOpen}>
                <SelectField label="Filter by subject" hideLabel className="student-subject-filter"
                  value={activeSubject} onChange={setSubject}
                  options={[{ id: '', name: 'All subjects' }, ...subjects.map(name => ({
                    id: name, name, icon: <SubjectIcon subject={name} size={16} />,
                  }))]} />
              </div>
            )}
          </div>
        )}
        <Tabs.Panel key={view.id} value={view.id}>
          {tests.length ? (
            <AssignedTestList rows={tests.map(({ test, assignment }) => studentTestRow({
              id: test.id, title: test.title, subject: test.subject, maximum: test.max_marks,
              assignment, href: '#' + studentTestPath(test.id),
            }))} />
          ) : assigned.length && hasFilters ? (
            <div className="class-record-empty">
              <p role="status">No matching tests in this tab.</p>
              <Button variant="outline" onClick={clearFilters}>Clear filters</Button>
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

  const [draftMarks, setDraftMarks] = useState(() => assignment.submitted_marks?.toString() ?? '')
  const savedMarks = assignment.submitted_marks
  const unchanged = savedMarks !== null && draftMarks.trim() !== '' && Number(draftMarks) === savedMarks
  const validateMarks = marksValidator(test.max_marks, setMarksError)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || unchanged) return
    const feedback = feedbackForAction(event.currentTarget)
    const parsed = validateMarks(
      new FormData(event.currentTarget).get('marks'),
    )
    if (!parsed.success) {
      feedback('error')
      event.currentTarget.querySelector<HTMLInputElement>('input')?.focus()
      return
    }
    if (parsed.data === savedMarks) return
    setBusy(true)
    setError('')
    const notification = toast.loading('Submitting marks…')
    try {
      await submitMarks(client, test.id, parsed.data)
      toast.success('Marks submitted for teacher approval.', { id: notification })
      feedback('success')
      await refresh().catch(() => false)
    } catch (cause) {
      const conflict = needsAssignmentRefresh(cause)
      toast.error(conflict ? 'This test changed. Review the latest details.' : 'Marks weren’t submitted. Try again.', { id: notification })
      setError(errorMessage(cause))
      feedback('error')
      if (conflict) await refresh().catch(() => false)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="people-page student-workspace student-detail">
      <PageHeader
        title={test.title}
        description={
          <span className="student-test-meta flex flex-wrap items-center gap-x-4 gap-y-1">
            <SubjectLabel subject={test.subject} />
            {test.published_at && <time dateTime={test.published_at}>Assigned {dateLabel(test.published_at)}</time>}
            {!result && <span className={status === 'Absent' ? undefined : 'student-detail-max'}>{test.max_marks} marks</span>}
            {assignment.group_label && <span>{sharedLabel(assignment)}</span>}
          </span>
        }
      />
      <div className="student-detail-content" data-entry={!result}>
        {result ? (
          <section className="class-stats student-detail-result" aria-label="Your approved result">
            <div className="student-detail-state-heading">
              <h2>Your result</h2>
              <Status label={status} />
            </div>
            <div className="student-detail-score">
              <p><strong>{approved}</strong><span> / {test.max_marks} marks</span></p>
              <GradeChip grade={result.grade} label={`${result.grade} · ${result.percentage}%`} />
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
                    <FieldLabel htmlFor="student-marks" className="max-md:sr-only">
                      Marks out of {test.max_marks}
                    </FieldLabel>
                    <div className="student-detail-input-wrap">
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
                          setDraftMarks(event.target.value)
                          validateMarks(event.target.value)
                        }}
                        onBlur={(event) => validateMarks(event.target.value)}
                        value={draftMarks}
                        disabled={busy}
                      />
                      <span aria-hidden="true" className="student-detail-denominator">/ {test.max_marks}</span>
                    </div>
                    <FieldDescription id="student-marks-hint">
                      {assignment.submitted_marks === null
                        ? 'You can edit your marks until approval.'
                        : `Submitted ${assignment.submitted_marks} of ${test.max_marks}. You can edit until approval.`}
                    </FieldDescription>
                    {marksError && (
                      <FieldError id="student-marks-error">
                        {marksError}
                      </FieldError>
                    )}
                    <Button type="submit" disabled={busy || unchanged}>
                      {busy
                        ? 'Submitting…'
                        : assignment.submitted_marks === null
                          ? 'Submit marks'
                          : 'Update marks'}
                    </Button>
                  </Field>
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

