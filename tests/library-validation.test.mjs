import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  chargedBytes,
  checkCapacity,
  libraryLimit,
  libraryTitle,
  sourceSchema,
} from '../src/features/library/validation.ts'

test('source storage counts original file bytes and UTF-8 extracted text', () => {
  assert.equal(chargedBytes('é'), 2)
  assert.equal(chargedBytes('notes', 100), 100)
  assert.equal(checkCapacity('notes', 100, 100), 100)
  assert.throws(() => checkCapacity('notes', 99, 100), /too little space/)
  assert.throws(() => checkCapacity('notes', libraryLimit, libraryLimit + 1), /exceeds/)
})

test('subject and source names support readable multilingual text', () => {
  assert.equal(libraryTitle(120).parse('  طبیعات  '), 'طبیعات')
  for (const name of ['', '   ', '\u200b', 'one\ntwo', 'a'.repeat(121)]) {
    assert.equal(libraryTitle(120).safeParse(name).success, false)
  }
})

test('sources keep multiline content and reject empty or binary content', () => {
  const base = { title: 'Past paper', kind: 'past_paper', content: 'Q1. Explain\nQ2. Calculate' }
  assert.equal(sourceSchema.parse(base).content, base.content)
  for (const content of ['', '\u200b', 'binary\u0000data']) {
    assert.equal(sourceSchema.safeParse({ ...base, content }).success, false)
  }
  assert.equal(sourceSchema.safeParse({ ...base, kind: 'unknown' }).success, false)
})
