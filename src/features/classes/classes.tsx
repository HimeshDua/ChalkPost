import { Mascot } from '../../components/mascots'
import { RecordTabs as Tabs } from '../../components/ui/record-tabs'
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
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight'
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check'
import { ClipboardTextIcon } from '@phosphor-icons/react/dist/csr/ClipboardText'
import { ClockIcon } from '@phosphor-icons/react/dist/csr/Clock'
import { FileMinusIcon } from '@phosphor-icons/react/dist/csr/FileMinus'
import { SlidersHorizontalIcon } from '@phosphor-icons/react/dist/csr/SlidersHorizontal'
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/csr/MagnifyingGlass'
import { UsersIcon } from '@phosphor-icons/react/dist/csr/Users'
import { Menu } from '@base-ui/react/menu'
import { classStudentCounts, rosterPage, type RosterFilter } from './roster'
import { useClassStudentLogins } from './use-class-student-logins'
import { AddStudent } from './add-student'

import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/input'
import { Empty, Notice } from '../../components/classroom'
import '../../styles/people.css'
import './classes-mobile.css'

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

export function Classes({ data, offline = false }: { data: ClassroomData; offline?: boolean }) {
  const avatars = new Map(data.profiles.map(profile => [profile.user_id, profile.avatar_key]))
  const members = new Map<string, ClassroomData['memberships']>()
  const students = new Set<string>()
  for (const member of data.memberships) {
    const batch = members.get(member.class_id)
    if (batch) batch.push(member)
    else members.set(member.class_id, [member])
    if (member.role === 'student') students.add(member.user_id)
  }
  return (
    <div className="people-page class-directory">
      <header className="directory-banner">
        <div>
          <h1 className={offline ? 'sr-only' : undefined}>Classes</h1>
          <p>{data.classes.length} {data.classes.length === 1 ? 'batch' : 'batches'} &middot; {students.size} {students.size === 1 ? 'student' : 'students'}</p>
        </div>
        <svg className="directory-books" viewBox="0 0 310 130" aria-hidden="true" focusable="false">
          <g stroke="#a6d3bb" strokeWidth="1.3" fill="none" opacity=".65">
            <circle cx="228" cy="22" r="15" /><path d="m208 29 40-14M36 38l6-9 6 9ZM276 57h9m-4.5-4.5v9" />
          </g>
          <g stroke="#24483f" strokeWidth="2" strokeLinejoin="round">
            <path fill="#d5e4ba" d="M42 102h72v12H42z"/><path fill="#f5c781" d="M50 89h70v13H50z"/>
            <path fill="#f4e8cd" d="M58 77h55v12H58z"/>
            <rect x="128" y="46" width="20" height="68" rx="3" fill="#80b6ac"/>
            <rect x="148" y="33" width="23" height="81" rx="3" fill="#f5ce92"/>
            <rect x="171" y="51" width="15" height="63" rx="2" fill="#efdcb9"/>
            <g transform="rotate(-16 216 113)">
              <rect x="200" y="48" width="18" height="66" rx="2" fill="#cc927e"/>
              <path d="M202 59h14m-14 5h14"/>
            </g>
            <path d="M131 58h14m6-13h17m-17 5h17m-17 52h17"/>
          </g>
          <path d="M22 115h257" stroke="#a6d3bb" strokeWidth="2" strokeLinecap="round"/>
        </svg>
      </header>
      {data.classes.length ? (
        <ul className="class-card-grid" aria-label="Your classes">
          {data.classes.map(group => {
            const roster = members.get(group.id) ?? []
            const teachers = roster.filter(member => member.role === 'teacher')
            const enrolled = roster.filter(member => member.role === 'student')
            return (
              <li key={group.id}>
                <a className="directory-class" href={'#/classes/' + group.id}>
                  <div className="directory-identity">
                    <ClassAvatar classId={group.id} avatarKey={group.avatar_key} />
                    <h2>{group.name}</h2>
                    <CaretRightIcon size={16} aria-hidden />
                  </div>
                  <div className="directory-teachers">
                    <div className="directory-faces" aria-hidden="true">
                      {teachers.slice(0, 2).map(t => <Mascot key={t.user_id} variant={avatars.get(t.user_id)} size={24} />)}
                    </div>
                    <span>{teachers.length > 0 && <span className="sr-only">{teachers.length === 1 ? 'Teacher' : 'Teachers'} </span>}{teachers.length ? teachers.map(t => t.display_name).join(', ') : 'No teacher assigned'}</span>
                  </div>
                  <div className="directory-roster">
                    <span>{enrolled.length} {enrolled.length === 1 ? 'student' : 'students'}</span>
                    <div className="directory-faces" aria-hidden="true">
                      {enrolled.slice(0, 4).map(m => <Mascot key={m.user_id} variant={avatars.get(m.user_id)} size={26} />)}
                    </div>
                  </div>
                </a>
              </li>
            )
          })}
        </ul>
      ) : <Empty title="No classes yet" description="Your classes will appear here once they are set up." />}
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
      <Tabs.Root defaultValue="students">
        <Tabs.List aria-label="Class records">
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
