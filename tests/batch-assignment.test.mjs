import { test } from 'node:test'
import { deepEqual, equal } from 'node:assert/strict'
import { runBatchAssignment } from '../src/features/tests/batch-assignment.ts'

const targets = ['a', 'b', 'c'].map(classId => ({ classId }))
const draftFor = classId => ({ id: `test-${classId}`, revision: 2 })

test('each class saves and publishes sequentially with its own revision and progress', async () => {
  const calls = [], progress = []
  const result = await runBatchAssignment({
    targets, mode: 'publish',
    saveDraft: async classId => { calls.push(`save:${classId}`); return draftFor(classId) },
    publishTest: async (classId, draft) => { calls.push(`publish:${classId}`); deepEqual(draft, draftFor(classId)) },
    onProgress: event => progress.push(event),
  })
  deepEqual(calls, ['save:a', 'publish:a', 'save:b', 'publish:b', 'save:c', 'publish:c'])
  deepEqual(progress.map(({ kind, classId }) => `${kind}:${classId}`), ['saving:a', 'publishing:a', 'published:a', 'saving:b', 'publishing:b', 'published:b', 'saving:c', 'publishing:c', 'published:c'])
  equal(result.kind, 'complete')
  deepEqual(result.completed.map(item => item.draft), targets.map(({ classId }) => draftFor(classId)))
  deepEqual(progress.map(item => item.index), [0, 0, 0, 1, 1, 1, 2, 2, 2])
  equal(progress.every(item => item.total === 3), true)
})

test('draft mode saves each class and never publishes', async () => {
  const result = await runBatchAssignment({
    targets, mode: 'draft', saveDraft: async classId => draftFor(classId),
    publishTest: async () => { throw Error('must not publish') },
  })
  equal(result.kind, 'complete')
  deepEqual(result.completed.map(item => item.kind), ['saved', 'saved', 'saved'])
})

test('uncertain save stops without retrying or writing later classes', async () => {
  const calls = [], progress = [], error = Error('response lost')
  const result = await runBatchAssignment({
    targets, mode: 'publish',
    saveDraft: async classId => { calls.push(`save:${classId}`); if (classId === 'b') throw error; return draftFor(classId) },
    publishTest: async classId => { calls.push(`publish:${classId}`) },
    onProgress: event => progress.push(event),
  })
  deepEqual(calls, ['save:a', 'publish:a', 'save:b'])
  equal(result.kind, 'stopped')
  equal(result.failure.stage, 'save')
  equal(result.failure.recovery, 'tests')
  equal(result.failure.error, error)
  equal('draft' in result.failure, false)
  deepEqual(result.completed.map(item => item.classId), ['a'])
  deepEqual(result.remainingClassIds, ['c'])
  equal(progress.at(-1), result.failure)
})

test('publish failure retains saved draft and revision and never retries the write', async () => {
  const calls = [], error = Error('publish response lost')
  const result = await runBatchAssignment({
    targets, mode: 'publish',
    saveDraft: async classId => { calls.push(`save:${classId}`); return draftFor(classId) },
    publishTest: async classId => { calls.push(`publish:${classId}`); throw error },
  })
  deepEqual(calls, ['save:a', 'publish:a'])
  equal(result.kind, 'stopped')
  equal(result.failure.stage, 'publish')
  equal(result.failure.recovery, 'tests')
  deepEqual(result.failure.draft, draftFor('a'))
  deepEqual(result.remainingClassIds, ['b', 'c'])
  deepEqual(result.completed, [])
})

test('explicit known draft resumes publishing without creating another draft', async () => {
  const calls = []
  const result = await runBatchAssignment({
    targets: [{ classId: 'a', savedDraft: draftFor('a') }], mode: 'publish',
    saveDraft: async () => { throw Error('must not create a duplicate') },
    publishTest: async (classId, draft) => calls.push({ classId, draft }),
  })
  equal(result.kind, 'complete')
  deepEqual(calls, [{ classId: 'a', draft: draftFor('a') }])
})

test('duplicate selections create only one draft per class', async () => {
  const calls = []
  const result = await runBatchAssignment({
    targets: [targets[0], targets[0]], mode: 'draft',
    saveDraft: async classId => { calls.push(classId); return draftFor(classId) },
    publishTest: async () => {},
  })
  deepEqual(calls, ['a'])
  equal(result.completed.length, 1)
  equal(result.completed[0].total, 1)
})

test('empty selection performs no writes', async () => {
  const result = await runBatchAssignment({
    targets: [], mode: 'publish',
    saveDraft: async () => { throw Error('must not save') },
    publishTest: async () => { throw Error('must not publish') },
  })
  deepEqual(result, { kind: 'complete', completed: [], remainingClassIds: [] })
})

test('duplicate selection preserves a known draft instead of creating a replacement', async () => {
  const result = await runBatchAssignment({
    targets: [{ classId: 'a', savedDraft: draftFor('a') }, { classId: 'a' }], mode: 'draft',
    saveDraft: async () => { throw Error('must preserve known draft') },
    publishTest: async () => {},
  })
  equal(result.kind, 'complete')
  deepEqual(result.completed[0].draft, draftFor('a'))
})
