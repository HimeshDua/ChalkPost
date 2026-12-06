import { useIsMobile } from '../../hooks/use-mobile'
import { StatCard } from '../classes/class-performance'
import { TestRing, ResultStages, ResultProgress } from './test-stats'
import { Chip } from '../../components/ui/chip'
import { ClassAvatar } from '../../components/class-avatar'
import { SubjectLabel } from '../../components/subject-icon'
import { ListPagination } from '../../components/list-pagination'
import { paginate } from '../../lib/paginate'
import { duplicateTestPath, teacherTestPath } from './test-link'
import { matchesTest, pendingByTest, type TeacherView } from './filters'
import { useRef, useState } from 'react'
import { ClipboardTextIcon } from '@phosphor-icons/react/dist/csr/ClipboardText'
import { CopyIcon } from '@phosphor-icons/react/dist/csr/Copy'
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/csr/MagnifyingGlass'
import { PencilSimpleIcon } from '@phosphor-icons/react/dist/csr/PencilSimple'
import { UsersIcon } from '@phosphor-icons/react/dist/csr/Users'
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
import { Card } from '../../components/ui/card'
import { Input } from '../../components/ui/input'
import { Button } from '../../components/ui/button'
import type { ClassroomData } from '../../domain/classroom'
import { Plus } from '../../components/icons'
import {
  ActionLink,
  SelectField,
  Empty,
  Status,
} from '../../components/classroom'
import './teacher.css'

export function TeacherTests({ data, offline = false, allowLocalDraft = true }: { data: ClassroomData; offline?: boolean; allowLocalDraft?: boolean }) {
  const mobile = useIsMobile()
  const reviewFilter = useRef<HTMLButtonElement>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  const [classFilter, setClassFilter] = useState('all')
  const [view, setView] = useState<TeacherView>('all')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const pending = pendingByTest(data.tests)
  const matching = data.tests.filter(test =>
    matchesTest(test, 'all', pending, classFilter, search),
  )
  const tests = matching.filter(test => matchesTest(test, view, pending, 'all', ''))
  const result = paginate(tests, page)
  const awaitingReview = matching.filter(test => pending.has(test.id))
  const backlog = [...awaitingReview].sort((a, b) => b.pending_count - a.pending_count).slice(0, 5)
  const submissions = awaitingReview.reduce((sum, test) => sum + test.pending_count, 0)
  const assigned = matching.filter(test => test.published_at)
  const assignedCount = assigned.length
  const reviewed = assigned.reduce((sum, test) => sum + test.reviewed_count, 0)
  const total = assigned.reduce((sum, test) => sum + test.assignment_count, 0)
  const awaitingMarks = total - reviewed - submissions
  const classesById = new Map(
    data.classes.map((group) => [group.id, group]),
  )
  const views = [
    { id: 'all', label: 'All tests', count: matching.length },
    { id: 'assigned', label: 'Assigned', count: assignedCount },
    { id: 'pending', label: 'To review', count: awaitingReview.length },
    { id: 'drafts', label: 'Drafts', count: matching.length - assignedCount },
  ] satisfies { id: TeacherView; label: string; count: number }[]

  const createTest = (!offline || allowLocalDraft) && (
    <ActionLink href="#/tests/new" size="default">
      <Plus data-icon="inline-start" />
      {offline ? 'Write a local draft' : 'Create test'}
    </ActionLink>
  )

  if (!data.tests.length) {
    return (
      <div className="tc-page">
        <h1 className="sr-only">Tests</h1>
        <Card className="tc-panel tc-library tc-library-empty">
          <Empty
            pose="peek"
            title={offline ? 'No saved tests' : 'Create your first test'}
            description={offline ? 'Reconnect to load your latest tests.' : 'Add questions, choose a class, and collect student marks for review.'}
            action={createTest}
          />
        </Card>
      </div>
    )
  }

  return (
    <div className="tc-page tc-tests-page">
      <h1 className="sr-only">Tests</h1>
      <div className="tc-library-scope">
        <SelectField hideLabel label="Filter by class" value={classFilter}
          options={[
            { id: 'all', name: 'All classes', icon: <UsersIcon aria-hidden="true" size={16} /> },
            ...data.classes.map(group => ({
              id: group.id, name: group.name,
              icon: <ClassAvatar classId={group.id} avatarKey={group.avatar_key} className="size-5" />,
            })),
          ]}
          onChange={value => { setClassFilter(value); setPage(1) }} />
        {mobile && createTest}
      </div>
      <section className="class-stats tc-test-summary" aria-label="Results for matching tests">
        <div className="class-stats-grid">
          <StatCard title="Tests assigned" value={<>{assignedCount}<small> of {matching.length}</small></>}
            detail={<p>{matching.length - assignedCount} drafts (amber) and {assignedCount} assigned tests (green) match your search and class.</p>}>
            <TestRing value={assignedCount} total={matching.length} />
          </StatCard>
          <StatCard title="Pending review" value={submissions ? (
            <button type="button" className="text-link underline-offset-4 hover:underline" aria-label={`Show tests with ${submissions} submissions pending review`}
              onClick={() => { setView('pending'); setPage(1); reviewFilter.current?.focus() }}>{submissions}</button>
          ) : 0} detail={<>
            <p>{submissions} submissions across {awaitingReview.length} tests need review. Bars show {awaitingMarks} awaiting marks, {submissions} pending review and {reviewed} reviewed, from left to right.</p>
            {backlog.length > 0 && <dl className="class-stat-bands" aria-label="Tests with the most pending submissions">
              {backlog.map(test => <div key={test.id}><dt>{test.title}</dt><dd>{test.pending_count}</dd></div>)}
            </dl>}
          </>}>
            <ResultStages open={awaitingMarks} pending={submissions} reviewed={reviewed} />
          </StatCard>
          <StatCard title="Results reviewed" value={<>{reviewed}<small> of {total}</small></>}
            detail={<p>Approved marks and recorded absences count as reviewed. {awaitingMarks} results are awaiting marks and {submissions} are pending review.</p>}>
            <ResultProgress label="Reviewed results" value={reviewed} total={total} />
          </StatCard>
        </div>
      </section>
      <section aria-label="Test library" className="tc-section">
        <Card className="tc-panel tc-library">
          <div className="tc-library-header">
            <ToggleGroup
              spacing={1}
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
                <ToggleGroupItem ref={id === 'pending' ? reviewFilter : undefined} value={id} className="tc-view" key={id}>
                  {label}
                  <Chip label={String(count)} />
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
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
              {!mobile && createTest}
            </div>
          </div>
          <div className="tc-library-results">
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
                    const group = classesById.get(test.class_id)
                    const classLabel = group ? (
                      <span className="tc-class-label">
                        <ClassAvatar classId={group.id} avatarKey={group.avatar_key} />
                        <span>{group.name}</span>
                      </span>
                    ) : 'Class unavailable'
                    const action = offline ? 'View summary' : test.published_at ? 'Review marks' : 'Edit draft'
                    const Icon = test.published_at ? ClipboardTextIcon : PencilSimpleIcon
                    return (
                      <TableRow key={test.id} role="row">
                        <TableHead scope="row" className="tc-name">
                          <a href={href}>{test.title}</a>
                          <small className="tc-test-meta">
                            <SubjectLabel subject={test.subject} />
                            <span className="tc-test-meta-mobile">{classLabel}</span>
                            <span className="tc-test-meta-mobile">{test.max_marks} marks</span>
                          </small>
                        </TableHead>
                        <TableCell className="tc-test-class">
                          {classLabel}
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
                              {test.recipient_count == null
                                ? 'Whole class'
                                : test.recipient_count === 1
                                  ? '1 selected'
                                  : test.recipient_count + ' selected'}
                            </small>
                          )}
                          {count > 0 && <small>{count} to review</small>}
                        </TableCell>
                        <TableCell className="tc-table-end">
                          <div className="inline-flex flex-wrap justify-end gap-2">
                          {!offline && <Tooltip>
                            <TooltipTrigger render={<a href={'#' + duplicateTestPath(test.id)} aria-label={'Duplicate ' + test.title} />} className="tc-row-action">
                              <CopyIcon size={18} aria-hidden="true" />
                            </TooltipTrigger>
                            <TooltipContent>Duplicate test</TooltipContent>
                          </Tooltip>}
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
          </div>
        </Card>
      </section>
    </div>
  )
}
