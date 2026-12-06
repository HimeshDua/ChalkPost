import { SubjectIcon } from '../../components/subject-icon'
import { useId, useRef, useState } from 'react'
import { SlidersHorizontalIcon } from '@phosphor-icons/react/dist/csr/SlidersHorizontal'
import { StudentTestTable, studentTestRow } from '../tests/student-test-table'
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/csr/MagnifyingGlass'
import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import { Empty, SelectField } from '../../components/classroom'
import { ListPagination } from '../../components/list-pagination'
import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/input'
import { dateLabel, sharedLabel } from '../../domain/classroom'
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

export function StudentHistory({ rows, multipleClasses }: {
  rows: Rows; multipleClasses: boolean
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
  const entries = rows.map(row => ({
    ...studentTestRow({
      ...row,
      subject: row.subject.trim() || 'Other',
      metadata: [multipleClasses && row.classroom, dateLabel(row.date)].filter(Boolean).join(' · '),
    }),
    classroom: row.classroom,
  }))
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
    <>
      {rows.length > 0 && (
        <div className="class-record-tools history-tools">
          <label className="people-search">
            <MagnifyingGlassIcon aria-hidden />
            <Input ref={input} type="search" aria-label="Search test history" placeholder="Search tests"
              value={query} onChange={e => { setQuery(e.target.value); setPage(1) }} />
          </label>
          <Button variant="outline" aria-expanded={filtersOpen} aria-controls={filtersId}
            onClick={() => setFiltersOpen(open => !open)}>
            <SlidersHorizontalIcon aria-hidden />Filters{filterCount > 0 && <span>({filterCount})</span>}
          </Button>
          {active && <Button variant="ghost" onClick={clear}><XIcon aria-hidden />Clear filters</Button>}
          <span className="sr-only" role="status" aria-atomic="true">{matches.length} of {rows.length} tests</span>
          <div id={filtersId} className="history-filters" hidden={!filtersOpen}>
            <Filter label="subject" options={subjects} value={subject} change={v => { setSubject(v); setPage(1) }} />
            <Filter label="status" options={statuses} value={status} change={v => { setStatus(v); setPage(1) }} />
            <Filter label="grade" options={grades} value={grade} change={v => { setGrade(v); setPage(1) }} />
          </div>
        </div>
      )}
      {!rows.length ? <Empty pose="sleep" title="No tests yet" description="Assigned tests and marks will appear here." />
        : !matches.length ? <Empty pose="search" title="No matching tests" description="Try another search or clear the filters." />
        : <StudentTestTable label="Test history" rows={result.rows} />}
      {result.pageCount > 1 && <ListPagination result={result} item="test" onChange={setPage} />}
    </>
  )
}
