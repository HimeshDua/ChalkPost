import assert from 'node:assert/strict'
import test from 'node:test'
import { loadPages } from '../src/data/load-pages.ts'

test('reads inclusive ranges without dropping boundary rows', async () => {
  for (const length of [0, 1, 500, 1001]) {
    const rows = Array.from({ length }, (_, i) => i)
    const calls = []
    const actual = await loadPages(async (from, to) => {
      calls.push([from, to])
      return { data: rows.slice(from, to + 1), error: null }
    })
    assert.deepEqual(actual, rows)
    assert.deepEqual(calls, [[0, 499], [500, 999], [1000, 1499]].slice(0, Math.floor(length / 500) + 1))
  }
})

test('later failures reject the entire read', async () => {
  await assert.rejects(loadPages(async from => from
    ? { data: null, error: new Error('access denied') }
    : { data: Array(500), error: null }), /access denied/)
})

test('cancellation discards late responses and prevents further pages', async () => {
  const controller = new AbortController()
  let calls = 0
  const query = async () => {
    calls++
    controller.abort()
    return { data: Array(500), error: null }
  }
  await assert.rejects(loadPages(query, controller.signal), { name: 'AbortError' })
  await assert.rejects(loadPages(query, controller.signal), { name: 'AbortError' })
  assert.equal(calls, 1)
})
