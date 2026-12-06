import type { ClassroomData, TestHeader } from '../../domain/classroom'
import { ExportMenu } from './export-menu'
import { resultRows, resultsCsv } from './result-report'

export function ResultExport({ data, tests, title }: { data: ClassroomData; tests: TestHeader[]; title: string }) {
  const testIds = new Set(tests.map(test => test.id))
  const hasRows = data.assignments.some(assignment => testIds.has(assignment.test_id))
  return (
    <ExportMenu label="results" title={title} suffix="results" disabled={!hasRows}
      csv={() => resultsCsv(resultRows(data, tests))}
      pdf={async () => (await import('./results-pdf')).resultsPdf(title, resultRows(data, tests))} />
  )
}
