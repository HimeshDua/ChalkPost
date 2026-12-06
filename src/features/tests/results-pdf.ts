import type { ResultRow } from './result-report'
import type { TDocumentDefinitions } from 'pdfmake/interfaces'
import pdfMake from 'pdfmake/build/pdfmake'
import fonts from 'pdfmake/build/vfs_fonts'

pdfMake.addVirtualFileSystem(fonts)

export function pdfBlob(doc: TDocumentDefinitions) {
  return pdfMake.createPdf(doc).getBlob()
}

export function resultsPdf(title: string, rows: ResultRow[]) {
  const doc: TDocumentDefinitions = {
    info: { title: title + ' results', creator: 'ChalkPost' },
    pageSize: 'A4', pageOrientation: 'landscape', pageMargins: [32, 36, 32, 36],
    defaultStyle: { fontSize: 10, color: '#222222' },
    content: [
      { text: title + ' results', fontSize: 20, bold: true },
      { text: 'Exported ' + new Date().toLocaleDateString('en-PK') + '  |  Percentages and grades are shown for approved marks only.', margin: [0, 6, 0, 16], color: '#555555' },
      { layout: 'lightHorizontalLines', table: {
        headerRows: 1, widths: ['*', '*', 85, 82, 65, 38, 40],
        body: [
          ['Student', 'Test', 'Subject', 'Status', 'Marks', '%', 'Grade'].map(text => ({ text, bold: true })),
          ...rows.map(row => [row.student, row.test, row.subject, row.status,
            row.marks === null ? '' : row.marks + ' / ' + row.maximum,
            String(row.percentage ?? ''), row.grade ?? '']),
        ],
      } },
    ],
    footer: (page, total) => ({ text: page + ' / ' + total, alignment: 'right', margin: [0, 8, 32, 0], fontSize: 9 }),
  }
  return pdfBlob(doc)
}
