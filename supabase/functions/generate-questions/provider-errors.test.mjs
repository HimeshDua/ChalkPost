import assert from 'node:assert/strict'
import test from 'node:test'
import { generationFailure } from './provider-errors.ts'

test('provider failures give a safe action without echoing provider messages or input', async () => {
  for (const [status, code, expected, pattern] of [
    [400, 'context_length_exceeded', 422, /token limit/],
    [413, '', 422, /less material/],
    [400, 'model_decommissioned', 422, /model list/],
    [401, '', 422, /Reconnect/],
    [403, '', 422, /permissions/],
    [402, '', 422, /billing/],
    [429, 'insufficient_quota', 422, /billing/],
    [429, '', 429, /17 seconds/],
    [429, 'too many tokens', 429, /17 seconds/],
    [400, 'json_validate_failed', 502, /invalid question/],
    [503, '', 502, /shortly/],
    [400, 'unknown', 422, /recommended/],
  ]) {
    const response = Response.json({ error: { code, message: 'private prompt and credentials' } },
      { status, headers: { 'retry-after': '17' } })
    const error = await generationFailure(response, 'example-model')
    assert.equal(error.status, expected)
    assert.match(error.message, pattern)
    assert.doesNotMatch(error.message, /private|credentials/)
  }
  const oversized = await generationFailure(new Response('secret'.repeat(6000), { status: 502 }), 'model')
  assert.equal(oversized.status, 502)
  assert.doesNotMatch(oversized.message, /secret/)
})
