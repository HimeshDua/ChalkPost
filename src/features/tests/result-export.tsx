import { Menu } from '@base-ui/react/menu'
import { CaretDownIcon } from '@phosphor-icons/react/dist/csr/CaretDown'
import { useState } from 'react'
import { Button } from '../../components/ui/button'
import { Notice } from '../../components/classroom'
import type { ClassroomData, TestHeader } from '../../domain/classroom'
import { resultRows, resultsCsv } from './result-report'

function download(content: Blob, filename: string) {
  const url = URL.createObjectURL(content)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function ResultExport({ data, tests, title, compact = false }: { compact?: boolean; data: ClassroomData; tests: TestHeader[]; title: string }) {
  const [error, setError] = useState('')
  const [exporting, setExporting] = useState(false)
  const testIds = new Set(tests.map(test => test.id))
  const hasRows = data.assignments.some(assignment => testIds.has(assignment.test_id))
  const filename = title.replace(/[^\p{L}\p{N}_-]+/gu, '-').slice(0, 80) || 'results'
  const exportCsv = () => download(new Blob([resultsCsv(resultRows(data, tests))], { type: 'text/csv;charset=utf-8' }), filename + '-results.csv')
  async function exportPdf() {
    if (exporting) return
    setError('')
    setExporting(true)
    try {
      const rows = resultRows(data, tests)
      const { resultsPdf } = await import('./results-pdf')
      download(await resultsPdf(title, rows), filename + '-results.pdf')
    } catch {
      setError('Could not create the PDF. Try again or export the CSV.')
    } finally {
      setExporting(false)
    }
  }
  return (
    <div className="grid min-w-0 gap-2">
      {compact ? (
        <Menu.Root>
          <Menu.Trigger disabled={!hasRows || exporting} render={<Button variant="outline" />}>
            {exporting ? 'Creating PDF...' : 'Export'} <CaretDownIcon aria-hidden />
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner align="end" sideOffset={6} className="z-50">
              <Menu.Popup aria-label="Export results" className="min-w-40 rounded-lg border bg-popover p-1 text-sm text-popover-foreground shadow-lg [&_[role=menuitem]]:cursor-pointer [&_[role=menuitem]]:rounded-md [&_[role=menuitem]]:px-3 [&_[role=menuitem]]:py-2.5 [&_[data-highlighted]]:bg-accent">
                <Menu.Item onClick={exportCsv}>CSV (Excel)</Menu.Item>
                <Menu.Item onClick={exportPdf}>PDF</Menu.Item>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      ) : (
        <div className="flex flex-wrap gap-2" aria-label="Export results">
        <Button type="button" variant="outline" disabled={!hasRows} onClick={exportCsv}>Export Excel CSV</Button>
        <Button type="button" variant="outline" disabled={!hasRows || exporting} onClick={exportPdf}>{exporting ? 'Creating PDF…' : 'Export PDF'}</Button>
        </div>
      )}
      {error && <Notice error>{error}</Notice>}
    </div>
  )
}
