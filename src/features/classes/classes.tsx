import { Dot } from '../../components/dot'
import { ClassPerformance } from './class-performance'
import { ListPagination } from '../../components/list-pagination'
import { StudentEditor, type EditorMode } from './student-editor'
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
} from '../../components/ui/card'
import { Skeleton } from '../../components/ui/skeleton'
import { useEffect, useRef, useState } from 'react'
import {
  errorMessage,
  listClassStudentLogins,
} from '../../data/backend'
import type { Backend } from '../../data/backend'
import type {
  Class,
  ClassroomData,
  Membership,
  StudentLogin,
} from '../../domain/classroom'
import { ClassAvatar } from '../../components/class-avatar'
import { Banner } from '@cloudflare/kumo/components/banner'
import { LayerCard } from '@cloudflare/kumo/components/layer-card'
import {
  CaretRightIcon, CheckIcon, ClipboardTextIcon, ClockIcon,
  FileMinusIcon, SlidersHorizontalIcon, InfoIcon, KeyIcon, MagnifyingGlassIcon, PencilSimpleIcon, UsersIcon,
} from '@phosphor-icons/react'
import { Menu } from '@base-ui/react/menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '../../components/ui/tooltip'
import { rosterPage, type RosterFilter } from './roster'
import { Progress } from '../../components/ui/progress'
import { AddStudent } from './add-student'
import { studentPath } from './student-record'
import { Mascot } from '../../components/mascots'
import { pendingByTest } from '../tests/filters'
import { teacherTestPath } from '../tests/test-link'

import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/input'
import { Empty, Notice, PageHeader } from '../../components/classroom'
import '../../styles/people.css'

function ClassMetrics({ enrolled, tests, pending }: { enrolled: number; tests: number; pending: number }) {
  return (
    <dl className="class-card-metrics metric-strip" aria-label="Class activity">
      <div>
        <dt>Students</dt>
        <dd>{enrolled}</dd>
      </div>
      <div>
        <dt>Assigned tests</dt>
        <dd>{tests}</dd>
      </div>
      <div>
        <dt>To review</dt>
        <dd data-pending={pending > 0}>{pending}</dd>
      </div>
    </dl>
  )
}

const filterIcons = {
  all: UsersIcon,
  pending: ClockIcon,
  assigned: ClipboardTextIcon,
  unassigned: FileMinusIcon,
}

const filters = {
  all: 'All students',
  pending: 'Marks to review',
  assigned: 'Has assigned tests',
  unassigned: 'No assigned tests',
} satisfies Record<RosterFilter, string>

function RosterFilters({ value, onChange }: { value: RosterFilter; onChange: (filter: RosterFilter) => void }) {
  return (
    <Menu.Root>
      <Menu.Trigger render={<Button variant="outline" />}>
        <SlidersHorizontalIcon weight="bold" aria-hidden="true" />
        {value === 'all' ? 'Filters' : filters[value]}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner className="z-50" align="end" sideOffset={6}>
          <Menu.Popup aria-label="Filter students" className="min-w-56 origin-[var(--transform-origin)] rounded-lg border bg-popover p-1 text-sm text-popover-foreground shadow-lg motion-safe:transition-[opacity,scale] motion-safe:duration-150 data-starting-style:scale-[0.98] data-starting-style:opacity-0 data-ending-style:opacity-0">
            <Menu.RadioGroup value={value} onValueChange={onChange}>
              {(Object.keys(filters) as RosterFilter[]).map(key => {
                const Icon = filterIcons[key]
                return (
                  <Menu.RadioItem
                    closeOnClick
                    key={key}
                    value={key}
                    className="roster-filter-option flex min-h-9 cursor-pointer items-center gap-2.5 rounded-md px-2.5 outline-none data-highlighted:bg-accent data-checked:font-medium [@media(any-pointer:coarse)]:min-h-11"
                  >
                    <Icon size={18} className="shrink-0 text-muted-foreground" aria-hidden="true" />
                    <span className="flex-1">{filters[key]}</span>
                    <Menu.RadioItemIndicator className="text-link">
                      <CheckIcon weight="bold" aria-hidden="true" />
                    </Menu.RadioItemIndicator>
                  </Menu.RadioItem>
                )
              })}
            </Menu.RadioGroup>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}

export function Classes({ data }: { data: ClassroomData }) {
  const students = data.memberships.filter(
    (member) => member.role === 'student',
  )
  const studentCount = new Set(students.map((member) => member.user_id)).size
  const pendingCounts = pendingByTest(data.assignments)
  return (
    <div className="people-page">
      <PageHeader
        title="Classes"
        description={`${data.classes.length} ${data.classes.length === 1 ? 'class' : 'classes'} · ${studentCount} ${studentCount === 1 ? 'student' : 'students'}`}
      />
      {data.classes.length ? (
        <section aria-label="Your classes" className="class-directory">
          {studentCount === 0 && (
            <Banner
              icon={<InfoIcon size={20} aria-hidden="true" />}
              description="Choose a class, then select Add student to start your roster."
            />
          )}
          <ul className="class-card-grid">
            {data.classes.map((group) => {
              const enrolled = students.filter(
                (member) => member.class_id === group.id,
              ).length
              const tests = data.tests.filter(
                (test) => test.class_id === group.id && test.published_at,
              )
              const pending = tests.reduce(
                (total, test) => total + (pendingCounts.get(test.id) ?? 0),
                0,
              )
              const testIds = new Set(tests.map((test) => test.id))
              const assignments = data.assignments.filter((assignment) =>
                testIds.has(assignment.test_id),
              )
              const reviewed = assignments.filter(
                (assignment) =>
                  assignment.approved_marks !== null ||
                  assignment.absent_at !== null,
              ).length
              return (
                <li key={group.id}>
                  <LayerCard
                    className="class-card"
                    render={<a href={'#/classes/' + group.id} />}
                  >
                    <h2>
                      <ClassAvatar name={group.name} />
                      <span className="class-card-name">{group.name}</span>
                      <CaretRightIcon size={16} weight="bold" aria-hidden="true" />
                    </h2>
                    <ClassMetrics enrolled={enrolled} tests={tests.length} pending={pending} />
                    {assignments.length > 0 && (
                      <div className="class-review-progress">
                        <div>
                          <span>Approved or marked absent</span>
                          <strong>{reviewed} / {assignments.length}</strong>
                        </div>
                        <Progress
                          aria-label={group.name + ' assignments approved or marked absent'}
                          value={(100 * reviewed) / assignments.length}
                        />
                      </div>
                    )}
                  </LayerCard>
                </li>
              )
            })}
          </ul>
        </section>
      ) : (
        <Empty
          title="No classes yet"
          description="Your classes will appear here once they are set up."
        />
      )}
    </div>
  )
}


function StudentRow({
  client,
  classId,
  member,
  login,
  avatar,
  mode,
  onEdit,
  onClose,
  refresh,
}: {
  client: Backend
  classId: string
  member: Membership
  login?: StudentLogin
  avatar?: string
  mode?: EditorMode
  onEdit: (mode: EditorMode) => void
  onClose: (mode: EditorMode) => void
  refresh: () => Promise<boolean>
}) {
  const [busy, setBusy] = useState(false)
  const studentName = member.display_name
  const canEdit =
    mode === 'name'
      ? login?.can_manage
      : mode === 'password' && login?.can_reset_password

  return (
    <li className="people-student">
      <div className="people-student-row">
        <a className="people-student-identity people-student-link" href={'#' + studentPath(member.user_id)} aria-label={'View ' + studentName + '’s student profile'}>
          <Mascot variant={avatar} size={36} />
          <div className="people-student-name">
            <strong>{studentName}</strong>
            {login?.username ? (
              <span>{login.username}</span>
            ) : (
              <span>Student</span>
            )}
          </div>
          <CaretRightIcon size={16} aria-hidden="true" className="people-student-chevron" />
        </a>
        {(login?.can_manage || login?.can_reset_password) && (
          <div className="roster-actions">
            {(['name', 'password'] as const).map(action => {
              const rename = action === 'name'
              if (!(rename ? login.can_manage : login.can_reset_password)) return null
              const label = rename ? 'Edit name' : 'Reset password'
              const Icon = rename ? PencilSimpleIcon : KeyIcon
              return (
                <Tooltip key={action}>
                  <TooltipTrigger render={
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={label + ' for ' + studentName}
                      aria-expanded={mode === action}
                      disabled={busy}
                      onClick={() => {
                        if (mode === action) onClose(action)
                        else onEdit(action)
                      }}
                    />
                  }>
                    <Icon className="size-[18px]" aria-hidden="true" />
                  </TooltipTrigger>
                  <TooltipContent>{label}</TooltipContent>
                </Tooltip>
              )
            })}
          </div>
        )}
      </div>
      {mode && canEdit && (
        <StudentEditor key={mode} client={client} classId={classId} studentId={member.user_id}
          studentName={studentName} mode={mode} busy={busy} setBusy={setBusy}
          refresh={refresh} onClose={onClose} />
      )}
    </li>
  )
}

function RosterEmpty({ search = '', filter = 'all', onClear }: {
  search?: string
  filter?: RosterFilter
  onClear?: () => void
}) {
  const searching = Boolean(search.trim())
  const pose = searching ? 'search' : filter === 'unassigned' ? 'cheer' : filter === 'all' ? 'peek' : 'sleep'
  const messages = {
    all: ['No students yet', 'Select Add student to create the first account for this class.'],
    pending: ['No marks to review', 'Students will appear here when they submit marks for review.'],
    assigned: ['No students with assigned tests', 'Students appear here once a test is assigned to them.'],
    unassigned: ['Everyone has an assigned test', 'Show all students to return to the full roster.'],
  }
  const [title, detail] = searching
    ? ['No matching students', 'Try a different name or login, or show all students.']
    : messages[filter]

  return (
    <div className="people-empty roster-empty">
      <Dot pose={pose} />
      <div role="status">
        <h3>{title}</h3>
        <p>{detail}</p>
      </div>
      {onClear && <Button variant="outline" onClick={onClear}>Show all students</Button>}
    </div>
  )
}

export function ClassDetail({
  group,
  data,
  client,
  refresh,
}: {
  group: Class
  data: ClassroomData
  client: Backend
  refresh: () => Promise<boolean>
}) {
  const [editor, setEditor] = useState<{
    studentId: string
    mode: EditorMode
  } | null>(null)
  const [logins, setLogins] = useState<StudentLogin[] | null>(null)
  const [loginError, setLoginError] = useState('')
  const [retry, setRetry] = useState(0)
  const searchInput = useRef<HTMLInputElement>(null)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<RosterFilter>('all')
  const [page, setPage] = useState(1)

  function changePage(next: number) {
    setPage(next)
    setEditor(null)
  }

  function clearFilters() {
    setSearch('')
    setFilter('all')
    changePage(1)
  }

  const [enrollmentMessage, setEnrollmentMessage] = useState('')

  useEffect(() => setEnrollmentMessage(''), [group.id])

  useEffect(() => {
    let current = true
    setLogins(null)
    setLoginError('')
    void listClassStudentLogins(client, group.id)
      .then((rows) => {
        if (current) setLogins(rows)
      })
      .catch((cause) => {
        if (current) setLoginError(errorMessage(cause))
      })
    return () => {
      current = false
    }
  }, [client, group.id, retry])

  const students = data.memberships.filter(
    (member) => member.class_id === group.id && member.role === 'student',
  )
  const profiles = new Map(
    data.profiles.map((profile) => [profile.user_id, profile]),
  )
  const studentLogins = new Map(
    logins?.map((login) => [login.student_id, login]),
  )
  const published = data.tests
    .filter(test => test.class_id === group.id && test.published_at)
    .sort((a, b) => Date.parse(b.published_at!) - Date.parse(a.published_at!))
  const assignedTests = new Set(published.map(test => test.id))
  const pendingCounts = pendingByTest(data.assignments)
  const pending = [...assignedTests].reduce(
    (total, testId) => total + (pendingCounts.get(testId) ?? 0),
    0,
  )
  const result = rosterPage({
    students, studentLogins, assignments: data.assignments, assignedTests, search, filter, page,
  })

  return (
    <div className="people-page class-detail">
      <header className="page-heading roster-title">
        <h1>{group.name}</h1>
        <p>
          {students.length} {students.length === 1 ? 'student' : 'students'}
          <span aria-hidden="true"> · </span>
          {published.length} assigned {published.length === 1 ? 'test' : 'tests'}
          {pending > 0 && (
            <>
              <span aria-hidden="true"> · </span>
              <strong>{pending} {pending === 1 ? 'mark' : 'marks'} to review</strong>
            </>
          )}
        </p>
      </header>
      <Card className="roster-card" aria-labelledby="roster-title">
        <CardHeader className="people-roster-heading">
          <CardTitle><h2 id="roster-title">Student roster</h2></CardTitle>
          <AddStudent
            key={group.id}
            client={client}
            classId={group.id}
            className={group.name}
            onAdded={(message) => {
              setEnrollmentMessage(message)
              clearFilters()
              setRetry((current) => current + 1)
              void refresh()
                .then((updated) => {
                  if (!updated)
                    setEnrollmentMessage(
                      message + ' Refresh the page to see the updated roster.',
                    )
                })
                .catch(() =>
                  setEnrollmentMessage(
                    message + ' Refresh the page to see the updated roster.',
                  ),
                )
            }}
          />
          {(students.length > 1 || search || filter !== 'all') && (
            <div className="roster-tools">
              <label className="people-search">
                <MagnifyingGlassIcon aria-hidden="true" />
                <Input
                  ref={searchInput}
                  type="search"
                  aria-label="Search students by name or login"
                  placeholder="Search students"
                  value={search}
                  onChange={event => {
                    setSearch(event.target.value)
                    changePage(1)
                  }}
                />
              </label>
              <RosterFilters
                value={filter}
                onChange={next => {
                  setFilter(next)
                  changePage(1)
                }}
              />
            </div>
          )}
        </CardHeader>
        <CardContent>
          {enrollmentMessage && (
            <div role="status" className="mb-4 text-sm text-muted-foreground">
              {enrollmentMessage}
            </div>
          )}
          {loginError && (
            <div className="people-roster-notice">
              <Notice error>{loginError}</Notice>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setLoginError('')
                  setRetry((current) => current + 1)
                }}
              >
                Retry account details
              </Button>
            </div>
          )}
          {!logins && !loginError && students.length > 0 && (
            <div
              className="people-roster-loading flex flex-col gap-2"
              role="status"
            >
              <span className="sr-only">Loading account details…</span>
              <Skeleton className="h-4 w-48 max-w-full" />
              <Skeleton className="h-4 w-64 max-w-full" />
            </div>
          )}
          {students.length ? (
            result.total ? (
              <ul className="people-student-list">
                {result.rows.map((member) => (
                  <StudentRow
                    key={member.user_id}
                    client={client}
                    classId={group.id}
                    member={member}
                    login={studentLogins.get(member.user_id)}
                    avatar={profiles.get(member.user_id)?.avatar_key}
                    mode={
                      editor?.studentId === member.user_id
                        ? editor.mode
                        : undefined
                    }
                    onEdit={(mode) =>
                      setEditor({ studentId: member.user_id, mode })
                    }
                    onClose={(mode) =>
                      setEditor((current) =>
                        current?.studentId === member.user_id &&
                        current.mode === mode
                          ? null
                          : current,
                      )
                    }
                    refresh={refresh}
                  />
                ))}
              </ul>
            ) : (
              <RosterEmpty
                search={search}
                filter={filter}
                onClear={() => {
                  clearFilters()
                  searchInput.current?.focus()
                }}
              />
            )
          ) : (
            <RosterEmpty />
          )}
        </CardContent>
        {result.pageCount > 1 ? (
          <ListPagination result={result} item="student" onChange={changePage} />
        ) : result.total > 0 && (search || filter !== 'all') ? (
          <p role="status" className="roster-match-count">
            {result.total} of {students.length} students
          </p>
        ) : null}
      </Card>
      <ClassPerformance group={group} data={data} />
      <section className="roster-tests" aria-labelledby="recent-tests-title">
        <header>
          <h2 id="recent-tests-title">Recent tests</h2>
          <Button nativeButton={false} variant="link" size="sm" render={<a href="#/tests" />}>
            All tests <CaretRightIcon aria-hidden="true" />
          </Button>
        </header>
        {published.length ? (
          <ul>
            {published.slice(0, 3).map(test => {
              const count = pendingCounts.get(test.id) ?? 0
              return (
                <li key={test.id}>
                  <a href={'#' + teacherTestPath(test.id, true)}>
                    <ClipboardTextIcon aria-hidden="true" />
                    <span>{test.title}<small>{test.subject}</small></span>
                    {count > 0 && <strong className="cp-label cp-label-blue">{count} to review</strong>}
                    <CaretRightIcon size={16} aria-hidden="true" />
                  </a>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="flex items-center gap-3">
            {students.length > 0 && <Dot pose="sleep" compact />}
            No tests assigned to this class yet.
          </p>
        )}
      </section>
    </div>
  )
}
