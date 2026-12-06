import assert from 'node:assert/strict'
import { test } from 'node:test'
import { modelOptions, preferredModel } from './model-options.ts'
const info = [
  { id: 'small', context: 4096, output: 4096, recommended: false, estimated: false },
  { id: 'classroom', context: 131072, output: 32768, recommended: true, estimated: false },
]
test('recommendations preserve explicit current and saved model choices', () => {
  assert.equal(preferredModel(['small', 'classroom'], info), 'classroom')
  assert.equal(preferredModel(['small', 'classroom'], info, 'small', 'classroom'), 'small')
  assert.equal(preferredModel(['small', 'classroom'], info, '', 'small'), 'small')
  assert.equal(preferredModel(['small', 'classroom'], info, 'retired', 'retired'), 'classroom')
  assert.equal(preferredModel(['small'], info), 'small')
  assert.equal(preferredModel(['small'], [], '', 'retired'), 'small')
})
test('recommendations keep model IDs intact and retain unmarked models', () => {
  assert.deepEqual(modelOptions(['small', 'classroom'], info), [
    { id: 'classroom', name: 'classroom (Recommended)' },
    { id: 'small', name: 'small' },
  ])
})
