import { useState } from 'react'
import { Button } from '../../components/ui/button'
import { Notice } from '../../components/classroom'
import type { ClassroomData, Test } from '../../domain/classroom'
import { resultRows, resultsCsv } from './result-report'

function download(content: Blob, filename: string) {
  const url = URL.createObjectURL(content)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function escapeHtml(value: string | number | null) {
  return String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
}

export function ResultExport({ data, tests, title }: { data: ClassroomData; tests: Test[]; title: string }) {
  const [error, setError] = useState('')
  const rows = resultRows(data, tests)
  const filename = title.replace(/[^\p{L}\p{N}_-]+/gu, '-').slice(0, 80) || 'results'
  function printPdf() {
    setError('')
    const popup = window.open('', '_blank')
    if (!popup) {
      setError('Allow pop-ups for ChalkPost to open the PDF print view.')
      return
    }
    popup.opener = null
    popup.document.write(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)} results</title><style>body{font:14px/1.5 system-ui,sans-serif;color:#17202b;margin:32px}h1{font-size:24px;margin-bottom:8px}p{color:#455260}table{width:100%;border-collapse:collapse;font-size:12px}th,td{text-align:left;padding:8px;border-bottom:1px solid #ccd2d8;overflow-wrap:anywhere}thead{display:table-header-group}tr{break-inside:avoid}button{padding:12px 20px;font:inherit;cursor:pointer;margin-bottom:20px}@page{size:A4 landscape;margin:15mm}@media print{body{margin:0}button,.print-help{display:none}}</style></head><body><button type="button" onclick="window.print()">Print or save as PDF</button><p class="print-help">Choose Save as PDF in your print options.</p><h1>${escapeHtml(title)}</h1><p>Results exported ${escapeHtml(new Date().toLocaleDateString('en-PK'))}. Only approved marks have a percentage and grade.</p><table><thead><tr>${['Student', 'Test', 'Subject', 'Status', 'Marks', '%', 'Grade'].map(label => `<th scope="col">${label}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${[row.student, row.test, row.subject, row.status, row.marks === null ? '' : row.marks + ' / ' + row.maximum, row.percentage, row.grade].map(value => `<td>${escapeHtml(value)}</td>`).join('')}</tr>`).join('')}</tbody></table></body></html>`)
    popup.document.close()
  }
  return (
    <div className="grid min-w-0 gap-2">
      <div className="flex flex-wrap gap-2" aria-label="Export results">
        <Button type="button" variant="outline" disabled={!rows.length} onClick={() => download(new Blob([resultsCsv(rows)], { type: 'text/csv;charset=utf-8' }), filename + '-results.csv')}>Export Excel CSV</Button>
        <Button type="button" variant="outline" disabled={!rows.length} onClick={printPdf}>Export PDF</Button>
      </div>
      {error && <Notice error>{error}</Notice>}
    </div>
  )
}
