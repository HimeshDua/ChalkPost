import { Tabs } from '@base-ui/react/tabs'
import { ClassRosterTable } from './class-roster-table'
import { ResultExport } from '../tests/result-export'
import { Dot } from '../../components/dot'
import { ClassStats, ClassTestsTable } from './class-performance'
import { ListPagination } from '../../components/list-pagination'
import type { EditorMode } from './student-editor'
import { Chip } from '../../components/ui/chip'
import { Card } from '../../components/ui/card'
import { LoadingRegion, LoadingRows } from '../../components/loading-layout'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Backend } from '../../data/backend'
import type {
  Class,
  ClassroomData,
} from '../../domain/classroom'
import { ClassAvatar } from '../../components/class-avatar'
import { ClassAvatarEditor } from './class-avatar-editor'
import { Banner } from '@cloudflare/kumo/components/banner'
import { LayerCard } from '@cloudflare/kumo/components/layer-card'
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight'
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check'
import { ClipboardTextIcon } from '@phosphor-icons/react/dist/csr/ClipboardText'
import { ClockIcon } from '@phosphor-icons/react/dist/csr/Clock'
import { FileMinusIcon } from '@phosphor-icons/react/dist/csr/FileMinus'
import { SlidersHorizontalIcon } from '@phosphor-icons/react/dist/csr/SlidersHorizontal'
import { InfoIcon } from '@phosphor-icons/react/dist/csr/Info'
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/csr/MagnifyingGlass'
import { UsersIcon } from '@phosphor-icons/react/dist/csr/Users'
import { Menu } from '@base-ui/react/menu'
import { classStudentCounts, rosterPage, type RosterFilter } from './roster'
import { useClassStudentLogins } from './use-class-student-logins'
import { Progress } from '../../components/ui/progress'
import { AddStudent } from './add-student'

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
              const pending = tests.reduce((n, test) => n + test.pending_count, 0)
              const assigned = tests.reduce((n, test) => n + test.assignment_count, 0)
              const reviewed = tests.reduce((n, test) => n + test.reviewed_count, 0)
              return (
                <li key={group.id}>
                  <LayerCard
                    className="class-card"
                    render={<a href={'#/classes/' + group.id} />}
                  >
                    <h2>
                      <ClassAvatar classId={group.id} avatarKey={group.avatar_key} />
                      <span className="class-card-name">{group.name}</span>
                      <CaretRightIcon size={16} weight="bold" aria-hidden="true" />
                    </h2>
                    <ClassMetrics enrolled={enrolled} tests={tests.length} pending={pending} />
                    {assigned > 0 && (
                      <div className="class-review-progress">
                        <div>
                          <span>Approved or marked absent</span>
                          <strong>{reviewed} / {assigned}</strong>
                        </div>
                        <Progress
                          aria-label={group.name + ' assignments approved or marked absent'}
                          value={(100 * reviewed) / assigned}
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


function RosterEmpty({ search = '', filter = 'all', onClear, action }: {
  search?: string
  filter?: RosterFilter
  onClear?: () => void
  action?: React.ReactNode
}) {
  const searching = Boolean(search.trim())
  const pose = searching ? 'search' : filter === 'unassigned' ? 'cheer' : filter === 'all' ? 'peek' : 'sleep'
  const messages = {
    all: ['No students yet', 'Add your first student to start assigning tests.'],
    pending: ['No marks to review', 'Students will appear here when they submit marks for review.'],
    assigned: ['No students with assigned tests', 'Students appear here once a test is assigned to them.'],
    unassigned: ['Everyone has an assigned test', 'Show all students to return to the full roster.'],
  }
  const [title, detail] = searching
    ? ['No matching students', 'Try a different name or login, or show all students.']
    : messages[filter]

  return (
    <div className="people-empty roster-empty">
      <Dot pose={pose} compact={!searching && filter === 'all'} />
      <div role="status">
        <h3>{title}</h3>
        <p>{detail}</p>
      </div>
      {action}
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
  const searchInput = useRef<HTMLInputElement>(null)
  const [search, setSearch] = useState('')
  const testSearchInput = useRef<HTMLInputElement>(null)
  const [testSearch, setTestSearch] = useState('')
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

  const students = useMemo(() => data.memberships.filter(
    member => member.class_id === group.id && member.role === 'student',
  ), [data.memberships, group.id])
  const rosterVersion = useMemo(() => students.map(member => member.user_id).sort().join(','), [students])
  const { logins: studentLogins, error: loginError, loading: loginLoading, retry: retryLogins } =
    useClassStudentLogins(client, students.length ? group.id : undefined, rosterVersion)
  const published = useMemo(() => data.tests
    .filter(test => test.class_id === group.id && test.published_at)
    .sort((a, b) => Date.parse(b.published_at!) - Date.parse(a.published_at!)), [data.tests, group.id])
  const countsByStudent = useMemo(() => classStudentCounts(data.assignments, published),
    [data.assignments, published])
  const avatars = useMemo(() => new Map(data.profiles.map(profile => [profile.user_id, profile.avatar_key])), [data.profiles])
  const query = testSearch.trim().toLocaleLowerCase()
  const visibleTests = query ? published.filter(test => (test.title + ' ' + test.subject).toLocaleLowerCase().includes(query)) : published
  const result = rosterPage({
    students, studentLogins, countsByStudent, search, filter, page,
  })

  const addStudent = (
    <AddStudent
      key={group.id}
      client={client}
      classId={group.id}
      className={group.name}
      avatarKey={group.avatar_key}
      onAdded={(message) => {
        setEnrollmentMessage(message)
        clearFilters()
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
  )
  const enrollmentNotice = enrollmentMessage && (
    <div role="status" className="enrollment-message text-sm text-muted-foreground">
      {enrollmentMessage}
    </div>
  )

  const header = (
    <div className="flex justify-end">
      <h1 className="sr-only">{group.name}</h1>
      <ClassAvatarEditor group={group} client={client} refresh={refresh} />
    </div>
  )
  if (!students.length && !published.length) {
    return (
      <div className="people-page class-detail">
        {header}
        <Card className="class-records">
          <RosterEmpty action={addStudent} />
          {enrollmentNotice}
        </Card>
      </div>
    )
  }

  return (
    <div className="people-page class-detail">
      {header}
      <ClassStats data={data} tests={published} />
      <Tabs.Root defaultValue="students" render={<Card className="class-records" />}>
        <Tabs.List className="class-record-tabs" aria-label="Class records">
          <Tabs.Tab value="students">Students <Chip label={String(students.length)} /></Tabs.Tab>
          <Tabs.Tab value="tests">Tests <Chip label={String(published.length)} /></Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="students" keepMounted>
          <div className="class-record-tools">
            {(students.length > 1 || search || filter !== 'all') && (
              <>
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
              </>
            )}
            {addStudent}
          </div>
          {enrollmentNotice}
          {loginError && (
            <div className="people-roster-notice">
              <Notice error>Could not load account details. {loginError}</Notice>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={retryLogins}
              >
                Retry account details
              </Button>
            </div>
          )}
          {loginLoading ? (
            <LoadingRegion label="Loading student account details…" className="people-roster-loading">
              <LoadingRows count={Math.min(students.length, 5)} avatar />
            </LoadingRegion>
          ) : result.total ? (
            <ClassRosterTable
              rows={result.rows} countsByStudent={countsByStudent} avatars={avatars} client={client} classId={group.id}
              studentLogins={studentLogins} editor={editor} refresh={refresh}
              onEdit={(studentId, mode) => setEditor({ studentId, mode })}
              onClose={(studentId, mode) => setEditor(current =>
                current?.studentId === studentId && current.mode === mode ? null : current)}
            />
          ) : students.length ? (
            <RosterEmpty search={search} filter={filter} onClear={() => {
              clearFilters()
              searchInput.current?.focus()
            }} />
          ) : <RosterEmpty />}
          {!loginLoading && result.pageCount > 1 ? (
            <ListPagination result={result} item="student" onChange={changePage} />
          ) : !loginLoading && result.total > 0 && (search || filter !== 'all') ? (
            <p role="status" className="roster-match-count">
              {result.total} of {students.length} students
            </p>
          ) : null}
        </Tabs.Panel>
        <Tabs.Panel value="tests">
          <div className="class-record-tools">
            {published.length > 0 && <label className="people-search">
              <MagnifyingGlassIcon aria-hidden="true" />
              <Input ref={testSearchInput} type="search" aria-label="Search tests by title or subject" placeholder="Search tests"
                value={testSearch} onChange={event => setTestSearch(event.target.value)} />
            </label>}
            <Button nativeButton={false} variant="link" render={<a href="#/tests" />}>
              All tests <CaretRightIcon aria-hidden="true" />
            </Button>
            {published.length > 0 && <ResultExport data={data} tests={visibleTests} title={group.name} />}
          </div>
          {query && !visibleTests.length ? <div className="class-record-empty">
            <p role="status">No tests match your search.</p>
            <Button variant="outline" onClick={() => { setTestSearch(''); testSearchInput.current?.focus() }}>Clear search</Button>
          </div> : <ClassTestsTable data={data} tests={visibleTests} />}
        </Tabs.Panel>
      </Tabs.Root>
    </div>
  )
}
