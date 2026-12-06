import { librarySubjects } from '../src/domain/subjects.ts'
import { test } from 'node:test'
import { isQuestionTypeLocked, readQuestion } from '../src/features/tests/question-text.ts'
import { equal, deepEqual } from 'node:assert/strict'
import { marksValidator, marksSchema, optionalAttemptCount, testEditorSchema } from '../src/features/tests/validation.ts'

test('MCQ type stays locked until both the prompt and every option are empty', () => {
  const blank = { kind: 'mcq', text: ' ', options: ['', '', '', ' '] }
  equal(isQuestionTypeLocked(blank), false)
  equal(isQuestionTypeLocked({ ...blank, text: 'What is frequency?' }), true)
  equal(isQuestionTypeLocked({ ...blank, options: ['', '', '', 'Hertz'] }), true)
  equal(isQuestionTypeLocked({ kind: 'mcq', ...readQuestion('Unit?\nA. Hz\nB. V\nC. W\nD. A') }), true)
  equal(isQuestionTypeLocked({ ...blank, kind: 'short', text: 'Describe a wave.' }), false)
})

const values = {
  title: ' Physics ',
  subject: ' Physics ',
  class_id: 'class',
  max_marks: '20',
  questions: [{ text: '' }],
  audience: 'class',
  selected: [],
}
const schema = publish => testEditorSchema({ classIds: ['class'], rosterIds: ['student'], publish })

test('marks accept zero and two decimals and reject blank, negative, excessive precision and out-of-range scores', () => {
  for (const value of ['0', ' .25 ', '19.99', '20'])
    equal(marksSchema(20).safeParse(value).success, true, value)
  for (const value of ['', ' ', '-1', 'NaN', 'Infinity', '0x10', '1e1', '20.01', '1.001'])
    equal(marksSchema(20).safeParse(value).success, false, value)
})

test('drafts retain required details and allow an unfinished question list', () => {
  const result = schema(false).parse(values)
  equal(result.draft.title, 'Physics')
  deepEqual(result.draft.questions, [])
  for (const change of [
    { title: ' ' },
    { subject: '' },
    { class_id: 'other' },
    { max_marks: '' },
    { max_marks: '0' },
    { max_marks: '10000.01' },
  ])
    equal(schema(false).safeParse({ ...values, ...change }).success, false)
})

test('assignment requires questions and valid enrolled recipients', () => {
  equal(schema(true).safeParse(values).success, false)
  const ready = { ...values, questions: [{ text: ' Explain motion. ' }] }
  equal(schema(true).safeParse(ready).success, true)
  equal(schema(true).safeParse({ ...ready, audience: 'selected' }).success, false)
  equal(
    schema(true).safeParse({ ...ready, audience: 'selected', selected: ['outsider'] }).success,
    false,
  )
  deepEqual(
    schema(true).parse({ ...ready, audience: 'selected', selected: ['student', 'student'] }).recipients,
    ['student'],
  )
  equal(
    testEditorSchema({ classIds: ['class'], rosterIds: [], publish: true }).safeParse(ready).success,
    false,
  )
})

test('test limits reject oversized fields and retain question text without interpreting markup', () => {
  for (const change of [
    { title: 'a'.repeat(161) },
    { subject: 'a'.repeat(121) },
    { questions: [{ text: 'a'.repeat(4001) }] },
    { questions: Array.from({ length: 101 }, () => ({ text: 'Q' })) },
  ])
    equal(schema(false).safeParse({ ...values, ...change }).success, false)
  deepEqual(
    schema(true).parse({ ...values, questions: [{ text: '<script>example</script>' }] }).draft.questions,
    [{ text: '<script>example</script>' }],
  )
})

test('negative marks explain the lower bound, while excessive precision explains decimals', () => {
  equal(marksSchema(20).safeParse('-1').error.issues[0].message, 'Marks must be at least 0.')
  equal(
    marksSchema(20).safeParse('1.234').error.issues[0].message,
    'Use a number with up to two decimal places.',
  )
})

test('marks reject pasted formatting, non-decimal notation and unreasonable numeric lengths', () => {
  for (const value of ['1,000', '20 marks', '+10', '1\n0', '2e0', '000'.repeat(15) + '1'])
    equal(marksSchema(20).safeParse(value).success, false, value)
  equal(marksSchema(20).parse(' 10.50 '), 10.5)
})

test('test fields reject invisible content and control characters while allowing international text', () => {
  for (const change of [
    { title: '\u200b\u200d' },
    { subject: '\u200b' },
    { title: 'Chapter\nOne' },
    { subject: 'Phy\u0000sics' },
    { questions: [{ text: '\u200b\u200d' }] },
    { questions: [{ text: 'Question\u0000text' }] },
  ])
    equal(schema(false).safeParse({ ...values, ...change }).success, false)

  const multilingual = {
    ...values,
    title: 'باب ۱ — حرکت',
    questions: [{ text: 'Find x².\n\tShow your work.\nحل کریں۔' }],
  }
  deepEqual(schema(true).parse(multilingual).draft.questions, multilingual.questions)
})

test('drafts distinguish the whole class from empty and populated selections', () => {
  equal(schema(false).parse({ ...values, audience: 'class', selected: ['student'] }).recipients, null)
  const selected = { ...values, audience: 'selected' }
  deepEqual(schema(false).parse({ ...selected, selected: [] }).recipients, [])
  deepEqual(schema(false).parse({ ...selected, selected: ['student'] }).recipients, ['student'])
  equal(schema(false).safeParse({ ...selected, selected: ['removed'] }).success, false)
})

test('only the five fixed subjects are valid for tests', () => {
  for (const subject of ['Math', 'Physics', 'Chemistry', 'ISL/Ethic', 'PST'])
    equal(schema(false).parse({ ...values, subject }).draft.subject, subject)
  for (const subject of ['Science', 'Maths', 'ISL/Ethic + PST', ''])
    equal(schema(false).safeParse({ ...values, subject }).success, false)
})

test('library hides custom subjects and reuses a Maths folder when Math is absent', () => {
  const rows = [
    { id: 'a', name: ' physics ', used_bytes: 120 },
    { id: 'b', name: 'Science' },
    { id: 'c', name: 'Maths' },
  ]
  const choices = librarySubjects(rows)
  deepEqual(choices.map(row => row.name), ['Math', 'Physics', 'Chemistry', 'ISL/Ethic', 'PST'])
  equal(choices[0].id, 'c')
  equal(choices[1].used_bytes, 120)
  equal(librarySubjects([...rows, { id: 'd', name: 'Math' }])[0].id, 'd')
})

test('marks validation rejects ambiguous input without changing its numeric meaning', () => {
  const schema = marksSchema(100)
  for (const value of ['0', '.5', '12.', '12.75']) equal(schema.safeParse(value).success, true, value)
  for (const value of ['', '.', '1,5', '1a2', '1e2', '-2', '1.2.3', '12.345', '12/20'])
    equal(schema.safeParse(value).success, false, value)
})

test('multiple-choice drafts round-trip their choices and require all four to assign', () => {
  const mcq = { text: 'Which quantity is measured in hertz?', options: ['Frequency', 'Length', 'Time', ''] }
  const input = { ...values, questions: [mcq] }
  const saved = schema(false).parse(input).draft.questions
  deepEqual(saved, [{ text: 'Which quantity is measured in hertz?\nA. Frequency\nB. Length\nC. Time\nD.' }])
  deepEqual(readQuestion(saved[0].text), mcq)
  equal(schema(true).safeParse(input).success, false)
  equal(schema(true).safeParse({ ...values, questions: [{ ...mcq, options: ['Frequency', 'Length', 'Time', 'Mass'] }] }).success, true)
  equal(schema(false).safeParse({ ...values, questions: [{ ...mcq, text: '' }] }).success, false)
  equal(schema(false).safeParse({ ...values, questions: [{ ...mcq, text: 'X'.repeat(4000) }] }).success, false)
  deepEqual(readQuestion('Explain wave motion.\nUse a labeled diagram.'), { text: 'Explain wave motion.\nUse a labeled diagram.' })
})

test('attempt rules default to all and stay valid as the paper changes', () => {
  equal(optionalAttemptCount(null, 5), null)
  equal(optionalAttemptCount(4, 5), 4)
  equal(optionalAttemptCount(4, 6), 4)
  equal(optionalAttemptCount(4, 4), null)
  equal(optionalAttemptCount(4, 3), null)
  equal(optionalAttemptCount(1, 2), 1)
  equal(optionalAttemptCount(0, 0), null)
})

test('teacher and student marks report errors and clear them for a valid zero', () => {
  const messages = []
  const parse = marksValidator(20, message => messages.push(message))
  equal(parse('21').success, false)
  equal(messages[0].length > 0, true)
  equal(parse('0').data, 0)
  equal(messages[1], '')
  equal(marksValidator(10)('11').message.length > 0, true)
})
