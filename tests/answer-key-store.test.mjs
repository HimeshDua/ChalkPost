import assert from 'node:assert/strict'
import test from 'node:test'
import { readAnswerKey, writeAnswerKey } from '../src/features/ai/answer-key-store.ts'

const questions = ['First?', 'Second?']
function client(result) {
  const calls = []
  return { calls, rpc(name, args) {
    calls.push({ name, args })
    return { abortSignal(signal) { calls.at(-1).signal = signal; return Promise.resolve(result) } }
  } }
}

test('store reads private answer keys and treats missing rows as unsaved', async () => {
  const signal = new AbortController().signal
  const backend = client({ data: [{ answers: ['One'], provider: 'openai' }], error: null })
  assert.deepEqual(await readAnswerKey(backend, 'test-id', questions, signal), { answers: ['One'], provider: 'openai' })
  assert.deepEqual(backend.calls, [{ name: 'read_teacher_answer_key', args: { p_test_id: 'test-id', p_questions: questions }, signal }])
  assert.equal(await readAnswerKey(client({ data: [], error: null }), 'test-id', questions, signal), null)
})

test('store rejects malformed responses rather than rendering unsafe or mismatched data', async () => {
  for (const data of [null, {}, [{ answers: ['One'], provider: 'other' }], [{ answers: [], provider: 'groq' }],
    [{ answers: ['1', '2', '3'], provider: 'groq' }], [{ answers: [''], provider: 'groq' }],
    [{ answers: ['One'], provider: 'groq' }, { answers: ['Two'], provider: 'groq' }]]) {
    await assert.rejects(readAnswerKey(client({ data, error: null }), 'test-id', questions, new AbortController().signal), /Could not read/)
  }
})

test('store saves the exact prefix, question list and provider; database failures reach callers', async () => {
  const signal = new AbortController().signal
  const backend = client({ error: null })
  await writeAnswerKey(backend, 'test-id', questions, ['One'], 'gemini', signal, [])
  assert.deepEqual(backend.calls, [{ name: 'write_teacher_answer_key', args: {
    p_test_id: 'test-id', p_questions: questions, p_answers: ['One'], p_provider: 'gemini',
    p_expected_answers: [],
  }, signal }])
  const failure = new Error('Teacher access required')
  await assert.rejects(readAnswerKey(client({ error: failure }), 'test-id', questions, signal), failure)
  await assert.rejects(writeAnswerKey(client({ error: failure }), 'test-id', questions, ['One'], 'gemini', signal, []), failure)
})

test('aborted calls do not send or accept answer keys', async () => {
  const controller = new AbortController()
  controller.abort()
  const backend = client({ data: [], error: null })
  await assert.rejects(readAnswerKey(backend, 'test-id', questions, controller.signal), { name: 'AbortError' })
  await assert.rejects(writeAnswerKey(backend, 'test-id', questions, ['One'], 'groq', controller.signal, []), { name: 'AbortError' })
  assert.equal(backend.calls.length, 0)
  const during = new AbortController()
  const pending = readAnswerKey(client({ data: [], error: null }), 'test-id', questions, during.signal)
  during.abort()
  await assert.rejects(pending, { name: 'AbortError' })
})
