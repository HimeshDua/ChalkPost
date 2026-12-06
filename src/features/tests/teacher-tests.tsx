import { ListPagination } from '../../components/list-pagination'
import { paginate } from '../../lib/paginate'
import { duplicateTestPath, teacherTestPath } from './test-link'
import { matchesTest, pendingByTest, type TeacherView } from './filters'
import { useRef, useState } from 'react'
import { ClipboardTextIcon, CopyIcon, MagnifyingGlassIcon, PencilSimpleIcon, UsersIcon } from '@phosphor-icons/react'
import { Tooltip, TooltipContent, TooltipTrigger } from '../../components/ui/tooltip'
import { ToggleGroup, ToggleGroupItem } from '../../components/ui/toggle-group'
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '../../components/ui/table'
import { ActivityStats } from '../../components/activity-stats'
import { Card, CardHeader, CardTitle } from '../../components/ui/card'
import { NativeSelect, NativeSelectOption } from '../../components/ui/native-select'
import { Input } from '../../components/ui/input'
import { Button } from '../../components/ui/button'
import type { ClassroomData } from '../../domain/classroom'
import { Plus } from '../../components/icons'
import {
  ActionLink,
  Empty,
  PageHeader,
  Status,
} from '../../components/classroom'
import './teacher.css'

export function TeacherTests({ data }: { data: ClassroomData }) {
  const searchInput = useRef<HTMLInputElement>(null)
  const [classFilter, setClassFilter] = useState('all')
  const [view, setView] = useState<TeacherView>('all')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const pending = pendingByTest(data.assignments)
  const submissions = [...pending.values()].reduce(
    (sum, count) => sum + count,
    0,
  )
  const published = data.tests.filter((test) => test.published_at).length
  const drafts = data.tests.length - published
  const matching = data.tests.filter(test =>
    matchesTest(test, 'all', pending, classFilter, search),
  )
  const tests = matching.filter(test => matchesTest(test, view, pending, 'all', ''))
  const result = paginate(tests, page)
  const assignedCount = matching.filter(test => test.published_at).length
  const classNames = new Map(
    data.classes.map((group) => [group.id, group.name]),
  )
  const views = [
    { id: 'all', label: 'All tests', count: matching.length },
    { id: 'assigned', label: 'Assigned', count: assignedCount },
    { id: 'pending', label: 'To review', count: matching.filter(test => pending.has(test.id)).length },
    { id: 'drafts', label: 'Drafts', count: matching.length - assignedCount },
  ] satisfies { id: TeacherView; label: string; count: number }[]

  if (!data.tests.length) {
    return (
      <div className="tc-page">
        <PageHeader title="Tests" />
        <Card className="tc-panel tc-library tc-library-empty">
          <Empty
            pose="peek"
            title="Create your first test"
            description="Add questions, choose a class, and collect student marks for review."
            action={
              <ActionLink href="#/tests/new">
                <Plus data-icon="inline-start" />
                Create test
              </ActionLink>
            }
          />
        </Card>
      </div>
    )
  }

  return (
    <div className="tc-page">
      <PageHeader
        title="Tests"
        action={
          <ActionLink href="#/tests/new">
            <Plus data-icon="inline-start" />
            Create test
          </ActionLink>
        }
      />
      <ActivityStats
        label="Test overview"
        items={[
          ['assigned', published],
          ['review', submissions],
          ['drafts', drafts],
        ]}
      />
      <section aria-labelledby="tests-heading" className="tc-section">
        <Card className="tc-panel tc-library">
          <CardHeader className="tc-library-header">
            <CardTitle role="heading" aria-level={2} id="tests-heading">Test library</CardTitle>
            <div className="tc-library-tools">
              <label>
                <MagnifyingGlassIcon aria-hidden="true" />
                <Input
                  id="test-search"
                  ref={searchInput}
                  type="search"
                  aria-label="Search tests by title or subject"
                  placeholder="Search title or subject"
                  value={search}
                  onChange={event => {
                    setSearch(event.target.value)
                    setPage(1)
                  }}
                />
              </label>
              <div className="tc-library-class">
                <UsersIcon aria-hidden="true" />
                <NativeSelect
                  aria-label="Filter by class"
                  value={classFilter}
                  onChange={event => {
                    setClassFilter(event.target.value)
                    setPage(1)
                  }}
                >
                  <NativeSelectOption value="all">All classes</NativeSelectOption>
                  {data.classes.map(group => (
                    <NativeSelectOption key={group.id} value={group.id}>{group.name}</NativeSelectOption>
                  ))}
                </NativeSelect>
              </div>
            </div>
          </CardHeader>
          <ToggleGroup
            className="tc-views"
            value={[view]}
            onValueChange={(values) => {
              const option = views.find((item) => item.id === values[0])
              if (option && option.id !== view) {
                setView(option.id)
                setPage(1)
              }
            }}
            aria-label="Test status filter"
          >
            {views.map(({ id, label, count }) => (
              <ToggleGroupItem value={id} className="tc-view" key={id}>
                {label}
                <span className="cp-label cp-label-muted">{count}</span>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          {tests.length ? (
            <Table className="tc-table tc-tests-table" aria-label="Class tests">
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">Test</TableHead>
                  <TableHead scope="col" className="tc-test-class">
                    Class
                  </TableHead>
                  <TableHead scope="col" className="tc-test-marks">
                    Marks
                  </TableHead>
                  <TableHead scope="col">Status</TableHead>
                  <TableHead scope="col">
                    <span className="sr-only">Action</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {result.rows.map((test) => {
                  const count = pending.get(test.id) ?? 0
                  const href =
                    '#' + teacherTestPath(test.id, Boolean(test.published_at))
                  const className = classNames.get(test.class_id)
                  const action = test.published_at ? 'Review marks' : 'Edit draft'
                  const Icon = test.published_at ? ClipboardTextIcon : PencilSimpleIcon
                  return (
                    <TableRow key={test.id} role="row">
                      <TableHead scope="row" className="tc-name">
                        <a href={href}>{test.title}</a>
                        <small>
                          {test.subject}
                          <span className="tc-test-meta-mobile">
                            {' '}
                            · {className ?? 'Class unavailable'} ·{' '}
                            {test.max_marks} marks
                          </span>
                        </small>
                      </TableHead>
                      <TableCell className="tc-test-class">
                        {className ?? '—'}
                      </TableCell>
                      <TableCell className="tc-test-marks">
                        {test.max_marks}
                      </TableCell>
                      <TableCell>
                        <Status
                          label={
                            count
                              ? 'Pending review'
                              : test.published_at
                                ? 'Assigned'
                                : 'Draft'
                          }
                        />
                        {!test.published_at && (
                          <small>
                            {test.draft_student_ids == null
                              ? 'Whole class'
                              : test.draft_student_ids.length === 1
                                ? '1 selected'
                                : test.draft_student_ids.length + ' selected'}
                          </small>
                        )}
                        {count > 0 && <small>{count} to review</small>}
                      </TableCell>
                      <TableCell className="tc-table-end">
                        <div className="inline-flex flex-wrap justify-end gap-2">
                        <Tooltip>
                          <TooltipTrigger render={<a href={'#' + duplicateTestPath(test.id)} aria-label={'Duplicate ' + test.title} />} className="tc-row-action">
                            <CopyIcon size={18} aria-hidden="true" />
                          </TooltipTrigger>
                          <TooltipContent>Duplicate test</TooltipContent>
                        </Tooltip>
                        <Tooltip>
                          <TooltipTrigger
                            render={<a href={href} aria-label={action + ' for ' + test.title} />}
                            className="tc-row-action"
                          >
                            <Icon size={18} aria-hidden="true" />
                          </TooltipTrigger>
                          <TooltipContent>{action}</TooltipContent>
                        </Tooltip>
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          ) : (
            <Empty
              pose={search.trim() ? "search" : "sleep"}
              title={
                search.trim()
                  ? 'No matching tests'
                  : view === 'pending'
                    ? 'No marks to review'
                    : view === 'drafts'
                      ? 'No drafts yet'
                      : view === 'assigned'
                        ? 'No assigned tests'
                        : classFilter !== 'all'
                          ? 'No tests for this class'
                          : 'No tests yet'
              }
              description={
                search.trim()
                  ? 'Try another title or subject, or clear your search.'
                  : classFilter !== 'all'
                    ? 'Choose another class or clear the filters to see all tests.'
                  : view === 'pending'
                    ? 'Tests appear here when students submit marks for approval.'
                    : 'Clear the filters to see all tests.'
              }
              action={
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setSearch('')
                    setClassFilter('all')
                    setView('all')
                    setPage(1)
                    searchInput.current?.focus()
                  }}
                >
                  Clear filters
                </Button>
              }
            />
          )}
          <ListPagination result={result} item="test" onChange={setPage} />
        </Card>
      </section>
    </div>
  )
}
