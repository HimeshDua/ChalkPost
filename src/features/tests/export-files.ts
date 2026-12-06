export type ExportFormat = 'pdf' | 'csv' | 'zip'
export type ExportSource = {
  title: string
  suffix: 'questions' | 'results'
  csv: () => string
  pdf: () => Promise<Blob>
}

export async function exportFile(format: ExportFormat, source: ExportSource) {
  const title = Array.from(source.title.replace(/[^\p{L}\p{N}_-]+/gu, '-')).slice(0, 60).join('').replace(/^-+|-+$/g, '')
  const base = (title || 'ChalkPost') + '-' + source.suffix
  const filename = base + '.' + format
  if (format === 'csv') {
    return { filename, content: new Blob([source.csv()], { type: 'text/csv;charset=utf-8' }) }
  }
  const pdf = await source.pdf()
  if (format === 'pdf') return { filename, content: pdf }

  const { zipSync, strToU8 } = await import('fflate')
  const archive = zipSync({
    [base + '.pdf']: new Uint8Array(await pdf.arrayBuffer()),
    [base + '.csv']: strToU8(source.csv()),
  }, { level: 0 })
  return { filename, content: new Blob([new Uint8Array(archive)], { type: 'application/zip' }) }
}
