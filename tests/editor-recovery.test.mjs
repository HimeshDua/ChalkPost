import { test } from 'node:test'
import { deepEqual, equal } from 'node:assert/strict'
import { clearRecovery, editorRecoverySchema, generationRecoverySchema, readRecovery, recoveryKey, writeRecovery } from '../src/features/tests/editor-recovery.ts'
import { savedQuestionBank } from '../src/features/tests/saved-question-bank.ts'

const draft = {
  id: null, title: 'Unfinished', subject: 'Physics', classId: 'class', maximum: '20',
  questions: [{ id: 3, kind: 'mcq', text: '', options: ['Hertz', '', '', ''] }],
  requestedCount: null, audience: 'selected', selected: ['student'], expectedRecipients: null,
}
function storage() {
  const values = new Map()
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) }
}

test('recovery keeps incomplete MCQs, recipients and separate user/editor keys', () => {
  const local = storage()
  const key = recoveryKey('teacher', 'new')
  equal(writeRecovery(local, key, draft), true)
  deepEqual(readRecovery(local, key, editorRecoverySchema), draft)
  equal(readRecovery(local, recoveryKey('other-teacher', 'new'), editorRecoverySchema), null)
  equal(readRecovery(local, recoveryKey('teacher', 'saved-draft'), editorRecoverySchema), null)
  clearRecovery(local, key)
  equal(readRecovery(local, key, editorRecoverySchema), null)
})

test('recovery safely rejects corrupt, expired and invalid payloads and blocked storage', () => {
  for (const raw of ['{', JSON.stringify({ savedAt: 0, value: draft }), JSON.stringify({ savedAt: Date.now(), value: { ...draft, questions: [] } })]) {
    equal(readRecovery({ getItem: () => raw }, 'key', editorRecoverySchema), null)
  }
  const blocked = { getItem() { throw Error('blocked') }, setItem() { throw Error('quota') } }
  equal(readRecovery(blocked, 'key', editorRecoverySchema), null)
  equal(writeRecovery(blocked, 'key', draft), false)
})

test('completed generation batches retain review choices and continuation settings', () => {
  const local = storage()
  const generation = { subject: 'Physics', subjectKey: 'Physics', sourceIds: ['source'], model: 'openai', kind: 'mcq', topic: 'Waves', guidance: '', count: '20', items: ['Question one', 'Question two'], chosen: ['Question one'] }
  writeRecovery(local, 'generation', generation)
  deepEqual(readRecovery(local, 'generation', generationRecoverySchema), generation)
})

test('question bank stays within the subject and excludes repeated and existing questions', () => {
  const tests = [
    { title: 'First', subject: 'Physics', questions: [{ text: '  Describe a wave. ' }, { text: 'Unit?\nA. Hz\nB. V\nC. W\nD. A' }] },
    { title: 'Second', subject: 'Physics', questions: [{ text: 'Describe   a wave.' }, { text: 'Define frequency.' }] },
    { title: 'Math', subject: 'Math', questions: [{ text: 'Add two numbers.' }] },
  ]
  deepEqual(savedQuestionBank(tests, 'Physics', ['describe a wave.']), [
    { title: 'First', text: 'Unit?\nA. Hz\nB. V\nC. W\nD. A' },
    { title: 'Second', text: 'Define frequency.' },
  ])
})
