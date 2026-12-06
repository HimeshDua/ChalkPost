import { useRef, useState } from 'react'
import { CaretRightIcon, MagnifyingGlassIcon, XIcon } from '@phosphor-icons/react'
import { Empty, Status } from '../../components/classroom'
import { ListPagination } from '../../components/list-pagination'
import { Button } from '../../components/ui/button'
import { Card } from '../../components/ui/card'
import { Input } from '../../components/ui/input'
import { NativeSelect, NativeSelectOption } from '../../components/ui/native-select'
import { dateLabel, gradeResult, marksStatus, sharedLabel } from '../../domain/classroom'
import { paginate } from '../../lib/paginate'
import type { studentRecord } from './student-record'
import './student-history.css'

type Rows = NonNullable<ReturnType<typeof studentRecord>>['history']
const statuses = ['Approved', 'Pending review', 'Awaiting marks', 'Absent']

function Filter({ label, options, value, change }: {
  label: string
  options: string[]
  value: string
  change: (value: string) => void
}) {
  return (
    <NativeSelect aria-label={'Filter by ' + label} value={value} onChange={e => change(e.target.value)}>
      <NativeSelectOption value="">All {label === 'status' ? 'statuses' : label + 's'}</NativeSelectOption>
      {options.map(option => <NativeSelectOption key={option} value={option}>{option}</NativeSelectOption>)}
    </NativeSelect>
  )
}

export function StudentHistory({ rows, multipleClasses }: { rows: Rows; multipleClasses: boolean }) {
  const input = useRef<HTMLInputElement>(null)
  const [page, setPage] = useState(1)
  const [query, setQuery] = useState('')
  const [subject, setSubject] = useState('')
  const [status, setStatus] = useState('')
  const [grade, setGrade] = useState('')
  const term = query.trim().toLowerCase()
  const active = Boolean(query || subject || status || grade)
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
    <Card className="record-history gap-0 py-0" role="region" aria-labelledby="student-history">
      <header>
        <div className="history-heading">
          <h2 id="student-history">Test history <span className="cp-label cp-label-muted" aria-hidden="true">{active ? matches.length + ' / ' + rows.length : rows.length}</span></h2>
          <span className="sr-only" role="status" aria-atomic="true">
            {matches.length} of {rows.length} {rows.length === 1 ? 'test' : 'tests'}
          </span>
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
          <Filter label="subject" options={subjects} value={subject} change={v => { setSubject(v); setPage(1) }} />
          <Filter label="status" options={statuses} value={status} change={v => { setStatus(v); setPage(1) }} />
          <Filter label="grade" options={grades} value={grade} change={v => { setGrade(v); setPage(1) }} />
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
                <small>{[row.subject, multipleClasses && row.classroom, dateLabel(row.date), sharedLabel(row.assignment)].filter(Boolean).join(' · ')}</small>
              </th>
              <td><Status label={row.status} /></td>
              <td><small aria-hidden="true">Marks</small><strong>{row.mark ?? '–'}</strong> <span className="text-muted-foreground">/ {row.maximum}</span></td>
              <td><small aria-hidden="true">Score</small>{row.result ? row.result.percentage + '%' : '–'}</td>
              <td><small aria-hidden="true">Grade</small>{row.result ? <span className="record-letter cp-label cp-label-blue">{row.result.grade}</span> : '–'}</td>
              <td aria-hidden="true"><CaretRightIcon /></td>
            </tr>
          ))}</tbody>
        </table>}
      {result.pageCount > 1 && <ListPagination result={result} item="test" onChange={setPage} />}
    </Card>
  )
}
