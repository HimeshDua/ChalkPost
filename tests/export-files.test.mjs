import assert from 'node:assert/strict'
import test from 'node:test'
import { unzipSync, strFromU8 } from 'fflate'
import { exportFile } from '../src/features/tests/export-files.ts'

const source = {
  title: 'Math / Chapter 1', suffix: 'questions',
  csv: () => 'Question,Prompt\r\n1,Example',
  pdf: async () => new Blob(['%PDF-1.7'], { type: 'application/pdf' }),
}

test('single downloads generate only the requested format', async () => {
  const unexpected = () => assert.fail('unrequested format')
  const csv = await exportFile('csv', { ...source, pdf: unexpected })
  assert.equal(csv.filename, 'Math-Chapter-1-questions.csv')
  assert.equal(await csv.content.text(), source.csv())
  const pdf = await exportFile('pdf', { ...source, suffix: 'results', csv: unexpected })
  assert.equal(pdf.filename, 'Math-Chapter-1-results.pdf')
  assert.equal(pdf.content.type, 'application/pdf')
})

test('combined export contains both original files with safe names', async () => {
  const file = await exportFile('zip', { ...source, title: '../Math' })
  assert.equal(file.filename, 'Math-questions.zip')
  assert.equal(file.content.type, 'application/zip')
  const entries = unzipSync(new Uint8Array(await file.content.arrayBuffer()))
  assert.deepEqual(Object.keys(entries).sort(), ['Math-questions.csv', 'Math-questions.pdf'])
  assert.equal(strFromU8(entries['Math-questions.csv']), source.csv())
  assert.equal(strFromU8(entries['Math-questions.pdf']), '%PDF-1.7')
})

test('failed PDF generation does not produce a partial archive', async () => {
  await assert.rejects(exportFile('zip', { ...source, pdf: async () => { throw Error('PDF failed') } }), /PDF failed/)
})
