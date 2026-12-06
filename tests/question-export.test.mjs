import { deepEqual, equal, match, doesNotMatch } from 'node:assert/strict'
import { test } from 'node:test'
import { questionCsv, questionDocument } from '../src/features/tests/question-export.ts'

const paper = {
  revision: 4,
  id: 'private-test-id',
  class_id: 'private-class-id',
  title: 'Fractions, "review"',
  subject: 'Mathematics',
  max_marks: 20,
  attempt_count: 1,
  created_at: '2026-11-01T12:00:00Z',
  created_by: 'private-teacher-id',
  draft_student_ids: ['private-recipient-id'],
  published_at: '2026-12-06T12:00:00Z',
  answer_key: 'private-answer-key',
  questions: [
    { text: 'Explain a fraction.\nUse an example.', answer: 'private-answer' },
    { text: 'Choose a half.\nA. 1/2\nB. 1/3\nC. 1/4\nD. 1/5', correct_option: 'private-correct-option' },
  ],
}

function documentText(value) {
  if (typeof value === 'string') return value
  if (Array.isArray(value)) return value.map(documentText).join('\n')
  if (value && typeof value === 'object') return [value.text, value.stack, value.content].map(documentText).join('\n')
  return ''
}

test('question CSV preserves metadata, numbered prompts and every choice', () => {
  const csv = questionCsv(paper)
  equal(csv.startsWith('\uFEFF'), true)
  match(csv, /"Question paper","Fractions, ""review"""/)
  match(csv, /"Subject","Mathematics"/)
  match(csv, /"Maximum marks","20"/)
  match(csv, /"Assigned date","6 Dec 2026"/)
  match(csv, /"Instructions","Attempt any 1 of the following 2 questions\."/)
  match(csv, /"1","Explain a fraction\.\nUse an example\.","","","",""/)
  match(csv, /"2","Choose a half\.","1\/2","1\/3","1\/4","1\/5"/)
  match(csv, /"Name",""/)
  match(csv, /"Class",""/)
})

test('A4 PDF definition includes paper details, student blanks and all choices', () => {
  const doc = questionDocument(paper)
  const text = documentText(doc.content)
  equal(doc.pageSize, 'A4')
  deepEqual(doc.pageMargins, [42, 42, 42, 42])
  for (const expected of [paper.title, paper.subject, '20 total marks', 'Assigned 6 Dec 2026', 'Name: ___', 'Class: ___',
    'Attempt any 1 of the following 2 questions.', 'Q1. Explain a fraction.\nUse an example.', 'Q2. Choose a half.',
    'A. 1/2', 'B. 1/3', 'C. 1/4', 'D. 1/5']) equal(text.includes(expected), true, expected)
})

test('exports exclude private fields and answer keys even if present on input objects', () => {
  for (const exported of [questionCsv(paper), JSON.stringify(questionDocument(paper))]) {
    doesNotMatch(exported, /private-|answer_key|correct_option|draft_student_ids|created_by/)
    doesNotMatch(exported, /2026-11-01/)
  }
})

test('draft exports omit assigned dates and default to attempting all questions', () => {
  const draft = { ...paper, published_at: null, attempt_count: null }
  const csv = questionCsv(draft)
  match(csv, /"Assigned date",""/)
  match(csv, /Attempt all questions\./)
  const text = documentText(questionDocument(draft).content)
  doesNotMatch(text, /Assigned/)
  match(text, /Attempt all questions\./)
  match(documentText(questionDocument({ ...paper, attempt_count: 2 }).content), /Attempt all questions\./)
})

test('CSV uses shared formula protection and preserves Unicode and multiline content', () => {
  const csv = questionCsv({ ...paper, title: '=HYPERLINK("test")', subject: '@formula', questions: [{ text: '+علی\nSecond line' }] })
  match(csv, /"'=HYPERLINK\(""test""\)"/)
  match(csv, /"'@formula"/)
  match(csv, /"'\+علی\nSecond line"/)
})
