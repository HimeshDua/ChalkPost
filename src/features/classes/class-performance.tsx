import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card'
import { Progress } from '../../components/ui/progress'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table'
import type { Class, ClassroomData } from '../../domain/classroom'
import { performanceSummary } from '../tests/result-report'
import { ResultExport } from '../tests/result-export'
import { teacherTestPath } from '../tests/test-link'
import './class-performance.css'

export function ClassPerformance({ group, data }: { group: Class; data: ClassroomData }) {
  const tests = data.tests.filter(test => test.class_id === group.id && test.published_at)
  const summary = performanceSummary(data.assignments, tests)
  return (
    <Card className="min-w-0" aria-labelledby="performance-heading">
      <CardHeader className="flex flex-wrap items-start justify-between gap-4">
        <div className="grid gap-1">
          <CardTitle><h2 id="performance-heading">Class performance</h2></CardTitle>
          <p className="max-w-prose text-sm text-muted-foreground">Each approved result counts equally. Absent students and unapproved marks are excluded from averages.</p>
        </div>
        <ResultExport data={data} tests={tests} title={group.name} />
      </CardHeader>
      <CardContent className="grid min-w-0 gap-6">
        <dl className="metric-strip class-performance-metrics" aria-label="Class results">
          <div><dt>Average score</dt><dd className="tabular-nums">{summary.average === null ? 'No results' : summary.average + '%'}</dd></div>
          <div><dt>Pass rate</dt><dd className="tabular-nums">{summary.passRate === null ? 'No results' : summary.passRate + '%'}</dd></div>
          <div><dt>Approved results</dt><dd className="tabular-nums">{summary.approved} / {summary.assigned}</dd></div>
          <div><dt>Absences</dt><dd className="tabular-nums">{summary.absent}</dd></div>
        </dl>
        {summary.approved ? <div className="grid gap-3" aria-label="Approved score distribution">
          {summary.bands.map(band => <div key={band.label} className="grid gap-1.5">
            <div className="flex flex-wrap justify-between gap-2 text-sm"><span>{band.label}</span><span className="tabular-nums">{band.count} {band.count === 1 ? 'result' : 'results'}</span></div>
            <Progress value={band.count / summary.approved * 100} aria-label={band.label + ': ' + band.count + ' results'} />
          </div>)}
          <p className="text-xs text-muted-foreground">A result passes at 40% or above.</p>
        </div> : <p className="text-sm text-muted-foreground">Approve student marks to see the class average and score distribution.</p>}
        {tests.length > 0 && <Table>
          <caption className="sr-only">Performance by assigned test</caption>
          <TableHeader><TableRow><TableHead>Test</TableHead><TableHead>Average</TableHead><TableHead>Approved</TableHead><TableHead>Absent</TableHead></TableRow></TableHeader>
          <TableBody>{tests.map(test => {
            const result = performanceSummary(data.assignments, [test])
            return <TableRow key={test.id}>
              <TableHead scope="row" className="min-w-36 whitespace-normal"><a className="text-link underline-offset-4 hover:underline" href={'#' + teacherTestPath(test.id, true)}>{test.title}</a><small className="block text-muted-foreground">{test.subject}</small></TableHead>
              <TableCell className="tabular-nums">{result.average === null ? 'Pending' : result.average + '%'}</TableCell>
              <TableCell className="tabular-nums">{result.approved} / {result.assigned}</TableCell>
              <TableCell className="tabular-nums">{result.absent}</TableCell>
            </TableRow>
          })}</TableBody>
        </Table>}
      </CardContent>
    </Card>
  )
}
