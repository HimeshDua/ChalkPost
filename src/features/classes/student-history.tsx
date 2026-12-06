import { GradeChip } from '../../components/ui/chip'
import { SubjectIcon, SubjectLabel } from '../../components/subject-icon'
import { useId, useRef, useState } from 'react'
import { SlidersHorizontalIcon } from '@phosphor-icons/react/dist/csr/SlidersHorizontal'
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight'
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/csr/MagnifyingGlass'
import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import { Empty, SelectField, Status } from '../../components/classroom'
import { ListPagination } from '../../components/list-pagination'
import { Button } from '../../components/ui/button'
import { Card } from '../../components/ui/card'
import { Input } from '../../components/ui/input'
import { dateLabel, gradeResult, marksStatus, sharedLabel } from '../../domain/classroom'
import { paginate } from '../../lib/paginate'
import type { studentRecord } from './student-record'
import './student-history.css'

type Rows = NonNullable<ReturnType<typeof studentRecord>>['history']
const statuses = ['Approved', 'Pending review', 'Awaiting marks', 'Absent']

function Filter({ label, options, value, change }: {
  label: 'subject' | 'status' | 'grade'
  options: string[]
  value: string
  change: (value: string) => void
}) {
  // Keep the active filter visible if a refresh removes its last matching row.
  const choices = value && !options.includes(value) ? [...options, value] : options
  const prefix = 'option:'
  return (
    <SelectField hideLabel label={'Filter by ' + label} value={value ? prefix + value : 'all'}
      onChange={id => change(id === 'all' ? '' : id.slice(prefix.length))}
      options={[
        { id: 'all', name: 'All ' + (label === 'status' ? 'statuses' : label + 's') },
        ...choices.map(option => ({
          id: prefix + option, name: option,
          icon: label === 'subject' ? <SubjectIcon subject={option} size={18} /> : undefined,
        })),
      ]} />
  )
}

export function StudentHistory({ rows, multipleClasses, mobileFilters = false }: {
  rows: Rows; multipleClasses: boolean; mobileFilters?: boolean
}) {
  const input = useRef<HTMLInputElement>(null)
  const filtersId = useId()
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [page, setPage] = useState(1)
  const [query, setQuery] = useState('')
  const [subject, setSubject] = useState('')
  const [status, setStatus] = useState('')
  const [grade, setGrade] = useState('')
  const term = query.trim().toLowerCase()
  const active = Boolean(query || subject || status || grade)
  const filterCount = [subject, status, grade].filter(Boolean).length
  const entries = rows.map(row => {
    const a = row.assignment
    const result = a.absent_at === null && a.approved_marks !== null
      ? gradeResult(a.approved_marks, row.maximum) : null
    return { ...row, subject: row.subject.trim() || 'Other', status: marksStatus(a), result,
      mark: a.absent_at === null ? a.approved_marks ?? a.submitted_marks : null }
  })
  const subjects = [...new Set(entries.map(row => row.subject))].sort()
  const grades = [...new Set(entries.flatMap(row => row.result ? [row.result] : [])
    .sort((a, b) => b.percentage - a.percentage).map(result => result.grade))]
  const matches = entries.filter(row =>
    (!subject || row.subject === subject) && (!status || row.status === status) &&
    (!grade || row.result?.grade === grade) &&
    [row.title, row.subject, row.classroom, sharedLabel(row.assignment)].join(' ').toLowerCase().includes(term))
  const result = paginate(matches, page)
  function clear() {
    setQuery('')
    setSubject('')
    setStatus('')
    setGrade('')
    setPage(1)
    input.current?.focus()
  }
  return (
    <Card className="record-history gap-0 py-0" data-mobile-filters={mobileFilters || undefined} role="region" aria-labelledby="student-history">
      <header>
        <div className="history-heading">
          <h2 id="student-history">Test history <span className="cp-label cp-label-muted" aria-hidden="true">{active ? matches.length + ' / ' + rows.length : rows.length}</span></h2>
          <span className="sr-only" role="status" aria-atomic="true">
            {matches.length} of {rows.length} {rows.length === 1 ? 'test' : 'tests'}
          </span>
          {mobileFilters && rows.length > 0 && <Button variant="outline" className="history-filter-toggle" aria-expanded={filtersOpen}
            aria-controls={filtersId} onClick={() => setFiltersOpen(open => !open)}>
            <SlidersHorizontalIcon aria-hidden />Filters{filterCount > 0 && <span className="cp-label cp-label-muted">{filterCount}</span>}
          </Button>}
          {active && rows.length > 0 && (
            <Button variant="outline" size="sm" onClick={clear}><XIcon aria-hidden />Clear filters</Button>
          )}
        </div>
        {rows.length > 0 && <div className="history-tools">
          <div className="relative min-w-0">
            <MagnifyingGlassIcon aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input ref={input} type="search" aria-label="Search test history" placeholder="Search tests" className="pl-9"
              value={query} onChange={e => { setQuery(e.target.value); setPage(1) }} />
          </div>
          <div id={filtersId} className="history-filters" data-open={filtersOpen}>
            <Filter label="subject" options={subjects} value={subject} change={v => { setSubject(v); setPage(1) }} />
            <Filter label="status" options={statuses} value={status} change={v => { setStatus(v); setPage(1) }} />
            <Filter label="grade" options={grades} value={grade} change={v => { setGrade(v); setPage(1) }} />
          </div>
        </div>}
      </header>
      {!rows.length ? <Empty pose="sleep" title="No tests yet" description="Assigned tests and marks will appear here." />
        : !matches.length ? <Empty pose="search" title="No matching tests" description="Try another search or clear the filters." />
        : <table className="history-table" aria-labelledby="student-history">
          <thead><tr><th>Test</th><th>Status</th><th>Marks</th><th>Score</th><th>Grade</th><th aria-hidden="true" /></tr></thead>
          <tbody>{result.rows.map(row => (
            <tr key={row.id}>
              <th scope="row">
                <a href={row.href}>{row.title}</a>
                <small><SubjectLabel subject={row.subject} /> &middot; {[multipleClasses && row.classroom, dateLabel(row.date), sharedLabel(row.assignment)].filter(Boolean).join(' \u00b7 ')}</small>
              </th>
              <td><Status label={row.status} /></td>
              <td><small aria-hidden="true">Marks</small><strong>{row.mark ?? '\u2013'}</strong> {row.mark !== null && <span className="text-muted-foreground">/ {row.maximum}</span>}</td>
              <td><small aria-hidden="true">Score</small>{row.result ? row.result.percentage + '%' : '\u2013'}</td>
              <td><small aria-hidden="true">Grade</small>{row.result ? <GradeChip grade={row.result.grade} className="record-letter" /> : '\u2013'}</td>
              <td aria-hidden="true"><CaretRightIcon /></td>
            </tr>
          ))}</tbody>
        </table>}
      {result.pageCount > 1 && <ListPagination result={result} item="test" onChange={setPage} />}
    </Card>
  )
}
