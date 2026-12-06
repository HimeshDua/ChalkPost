import { Popover } from '@base-ui/react/popover'
import { InfoIcon } from '@phosphor-icons/react/dist/csr/Info'
import { useMemo, type ReactNode } from 'react'
import { Card } from '../../components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table'
import { Progress } from '../../components/ui/progress'
import { SubjectIcon } from '../../components/subject-icon'
import type { Assignment, ClassroomData, TestHeader } from '../../domain/classroom'
import { performanceSummary } from '../tests/result-report'
import { teacherTestPath } from '../tests/test-link'
import './class-performance.css'

type ClassPerformanceProps = { data: ClassroomData; tests: TestHeader[] }

export function StatCard({ title, value, detail, children }: {
  title: string; value: ReactNode; detail: ReactNode; children?: ReactNode
}) {
  return (
    <Card className="class-stat">
      <div className="class-stat-heading">
        <h2>{title}</h2>
        <Popover.Root>
          <Popover.Trigger className="class-stat-info" aria-label={'About ' + title.toLowerCase()}>
            <InfoIcon size={16} aria-hidden="true" />
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner sideOffset={4} collisionPadding={12} className="z-50">
              <Popover.Popup className="class-stat-popup">
                <Popover.Title className="font-semibold">{title}</Popover.Title>
                {detail}
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      </div>
      <div className="class-stat-reading">
        <div className="class-stat-value">{value}</div>
        {children}
      </div>
    </Card>
  )
}

export function ClassStats({ data, tests }: ClassPerformanceProps) {
  const summary = useMemo(() => performanceSummary(data.assignments, tests), [data.assignments, tests])
  if (!summary.assigned) return null
  const peakCount = Math.max(1, ...summary.bands.map(band => band.count))
  const noScores = <><span aria-hidden="true">—</span><span className="sr-only">No approved scores</span></>

  return (
    <section className="class-stats" aria-label="Class performance">
      <div className="class-stats-grid">
        <StatCard title="Average score" value={summary.average === null ? noScores : summary.average + '%'}
          detail={<>
            <Popover.Description>Each approved result counts equally. The bars group scores from lowest to highest. Absences are excluded.</Popover.Description>
            {summary.approved > 0 && <dl className="class-stat-bands" aria-label="Approved scores by range">
              {summary.bands.map(band => <div key={band.label}><dt>{band.label}</dt><dd>{band.count}</dd></div>)}
            </dl>}
          </>}>
          {summary.approved > 0 && <div className="class-stat-bars" aria-hidden="true">
            {summary.bands.map(band => <span key={band.label} style={{height: (band.count / peakCount * 100) + '%'}} />)}
          </div>}
        </StatCard>
        <StatCard title="Pass rate" value={summary.passRate === null ? noScores : summary.passRate + '%'}
          detail={<Popover.Description>Green shows approved scores of 40% or higher. Red shows scores below 40%. Absences are excluded.</Popover.Description>}>
          {summary.passRate !== null && <svg className="class-pass-ring" viewBox="0 0 40 40" aria-hidden="true" focusable="false">
            <circle className="class-pass-track" cx="20" cy="20" r="16" />
            <circle className="class-pass-share" cx="20" cy="20" r="16" pathLength="100" strokeDasharray={summary.passRate + ' ' + (100 - summary.passRate)} transform="rotate(-90 20 20)" />
          </svg>}
        </StatCard>
        <StatCard title="Results approved"
          value={<>{summary.approved}<small> of {summary.assigned}</small></>}
          detail={<Popover.Description>You have approved marks for {summary.approved} of {summary.assigned} assigned results. {summary.absent} marked absent.</Popover.Description>}>
          <Progress className="class-stat-progress" data-complete={summary.approved === summary.assigned} value={summary.approved} max={summary.assigned}
            aria-label="Approved results" aria-valuetext={summary.approved + ' of ' + summary.assigned} />
        </StatCard>
      </div>
    </section>
  )
}

export function ClassTestsTable({ data, tests }: ClassPerformanceProps) {
  const byTest = useMemo(() => {
    const entries = new Map<string, Assignment[]>()
    for (const assignment of data.assignments) {
      let rows = entries.get(assignment.test_id)
      if (!rows) {
        rows = []
        entries.set(assignment.test_id, rows)
      }
      rows.push(assignment)
    }
    return entries
  }, [data.assignments])
  if (!tests.length) {
    return <p className="class-record-empty text-sm text-muted-foreground">No tests assigned to this class yet.</p>
  }

  return (
    <div className="class-performance-content">
      <Table className="class-performance-tests" role="table">
        <caption className="sr-only">Performance by assigned test</caption>
        <TableHeader role="rowgroup">
          <TableRow role="row">
            <TableHead scope="col" role="columnheader">Test</TableHead>
            <TableHead scope="col" role="columnheader">Average</TableHead>
            <TableHead scope="col" role="columnheader">Approved</TableHead>
            <TableHead scope="col" role="columnheader">Absent</TableHead>
            <TableHead scope="col" role="columnheader">Review</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody role="rowgroup">
          {tests.map(test => {
            const result = performanceSummary(byTest.get(test.id) ?? [], [test])
            const { pending } = result
            const reviewHref = '#' + teacherTestPath(test.id, true)
            return (
              <TableRow key={test.id} role="row">
                <TableHead scope="row" role="rowheader" className="class-performance-test">
                  <a href={reviewHref}>
                    <SubjectIcon subject={test.subject} size={26} />
                    <span>{test.title}<small className="class-performance-subject">{test.subject}</small></span>
                  </a>
                </TableHead>
                <TableCell role="cell" className="tabular-nums">
                  <span className="class-performance-mobile-label" aria-hidden="true">Average</span>
                  {result.average === null
                    ? <><span aria-hidden="true" className="class-average-empty">—</span><span aria-hidden="true" className="class-average-note">No scores</span><span className="sr-only">No approved scores</span></>
                    : result.average + '%'}
                </TableCell>
                <TableCell role="cell" className="tabular-nums">
                  <span className="class-performance-mobile-label" aria-hidden="true">Approved</span>
                  {result.approved} / {result.assigned}
                </TableCell>
                <TableCell role="cell" className="tabular-nums">
                  <span className="class-performance-mobile-label" aria-hidden="true">Absent</span>
                  {result.absent}
                </TableCell>
                <TableCell role="cell" className="class-performance-review" data-pending={pending > 0}>
                  {pending > 0 ? (
                    <a className="class-performance-review-link" href={reviewHref} aria-label={pending + ' to review for ' + test.title}>
                      {pending} to review
                    </a>
                  ) : <><span aria-hidden="true">—</span><span className="sr-only">Nothing to review</span></>}
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </div>
  )
}
