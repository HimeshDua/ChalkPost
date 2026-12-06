import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'

const hook = registerHooks({ resolve: (s, c, next) => next(s.replace('npm:zod@4.6.7', 'zod'), c) })
let planRequest, instruction, outputSchema
try {
  ;({ planRequest } = await import('./budget.ts'))
  ;({ instruction, outputSchema } = await import('./core.ts'))
} finally { hook.deregister() }
const input = { provider: 'groq', subjectId: crypto.randomUUID(), sourceIds: [], topic: 'Wave motion', kind: 'mcq', count: 5, exclude: [] }
const bytes = text => new TextEncoder().encode(text).length
function assertFits(plan, limits, provider = 'groq') {
  assert.ok(plan.maxTokens <= limits.output)
  assert.ok(bytes(instruction) + bytes(plan.user) + 192 + plan.maxTokens +
    (provider === 'grok' ? bytes(JSON.stringify(outputSchema)) : 0) <= limits.context)
  assert.ok(JSON.parse(plan.user).sourceExcerpts.length)
}

test('five MCQs fit a 4K model with useful source material and a bounded output', () => {
  const limits = { context: 4096, output: 4096 }
  const material = 'Wave motion transfers energy without a net movement of matter. '.repeat(100)
  const plan = planRequest(input, [{ title: 'Physics', text: material }], limits)
  assertFits(plan, limits)
  assert.ok(plan.maxTokens >= 1000)
  assert.ok(JSON.parse(plan.user).sourceExcerpts[0].text.length >= 200)
})

test('multilingual and escaped materials fit without splitting Unicode characters', () => {
  const limits = { context: 4096, output: 2048 }
  const original = 'حرکت کی لہریں 🌊 "توانائی"\n'.repeat(500)
  const plan = planRequest({ ...input, exclude: ['Old question '.repeat(20), 'Previous question'] }, [{ title: 'طبیعیات', text: original }], limits)
  assertFits(plan, limits)
  const text = JSON.parse(plan.user).sourceExcerpts[0].text
  assert.ok(original.startsWith(text))
  assert.equal(text.includes('\uFFFD'), false)
  assert.ok(text.length < original.length)
})

test('large exclusions never consume all material space and inputs stay immutable', () => {
  const current = { ...input, exclude: Array.from({ length: 100 }, (_, i) => i + ' previous '.repeat(25)) }
  const before = structuredClone(current)
  const excerpts = [{ title: 'Important source', text: 'Energy and waves '.repeat(1500) }]
  const plan = planRequest(current, excerpts, { context: 4096, output: 4096 })
  assertFits(plan, { context: 4096, output: 4096 })
  assert.ok(JSON.parse(plan.user).exclude.length < current.exclude.length)
  assert.deepEqual(current, before)
  assert.equal(excerpts[0].text.length, 'Energy and waves '.repeat(1500).length)
})

test('larger models retain ranked materials while output stays proportional to questions', () => {
  const excerpts = [{ title: 'First', text: 'Relevant passage' }, { title: 'Second', text: 'Other facts' }]
  const plan = planRequest(input, excerpts, { context: 128000, output: 32768 })
  assertFits(plan, { context: 128000, output: 32768 })
  assert.deepEqual(JSON.parse(plan.user).sourceExcerpts, excerpts)
  assert.ok(plan.maxTokens < 8192)
  assert.ok(plan.maxTokens > planRequest(input, excerpts, { context: 4096, output: 4096 }).maxTokens)
})

test('small models retain material at ten questions and match topics near passage ends', () => {
  const current = { ...input, count: 10, topic: 'Wave motion', exclude: ['Newest excluded question', 'Older excluded question'] }
  const material = 'General physics facts. '.repeat(200) + 'Wave motion transfers energy through a medium. '.repeat(30)
  const plan = planRequest(current, [{ title: 'Physics', text: material }], { context: 4096, output: 4096 })
  assertFits(plan, { context: 4096, output: 4096 })
  const data = JSON.parse(plan.user)
  assert.match(data.sourceExcerpts[0].text, /Wave motion/)
  assert.ok(data.sourceExcerpts[0].text.length >= 200)
  assert.equal(data.exclude[0], current.exclude[0])
})

test('Grok reserves its serialized schema and respects provider output limits', () => {
  const limits = { context: 8192, output: 1200 }
  const plan = planRequest({ ...input, provider: 'grok' }, [{ title: 'Waves', text: 'Wave motion transfers energy. '.repeat(500) }], limits)
  assertFits(plan, limits, 'grok')
  assert.equal(plan.maxTokens, 1200)
})

test('insufficient space fails before generation with an actionable public error', () => {
  for (const limits of [{ context: 1024, output: 8192 }, { context: 4096, output: 100 }, { context: NaN, output: 8192 }]) {
    assert.throws(() => planRequest(input, [{ title: 'Notes', text: 'Waves transfer energy.' }], limits), error => error.status === 422 && error.message.includes('fewer questions'))
  }
  assert.throws(() => planRequest(input, [{ title: 'Notes', text: '  ' }], { context: 4096, output: 4096 }), /too little space/)
})
