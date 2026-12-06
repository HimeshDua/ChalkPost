import { test } from 'node:test'
import { equal } from 'node:assert/strict'
import { duplicateTestId, duplicateTestPath, isLocalPreview, studentTestLink } from '../src/features/tests/test-link.ts'

test('student links preserve the app directory and omit teacher routes and query parameters', () => {
  equal(studentTestLink('https://school.example/app/?preview=true#/tests/42/review', '42'),
    'https://school.example/app/#/my-tests/42')
})

test('test identifiers stay inside one path segment', () => {
  equal(studentTestLink('https://school.example/', 'a/b#c'), 'https://school.example/#/my-tests/a%2Fb%23c')
})

test('loopback previews are identified before sharing', () => {
  for (const host of ['localhost', '127.0.0.1', '[::1]']) equal(isLocalPreview(host), true)
  equal(isLocalPreview('school.example'), false)
})

test('duplicate links round-trip identifiers without escaping into other routes', () => {
  const id = 'a/b#c?d&copy=other'
  equal(duplicateTestId(duplicateTestPath(id)), id)
  for (const route of ['/tests/new', '/tests/new?copy=', '/tests/newer?copy=id', '/my-tests/new?copy=id']) {
    equal(duplicateTestId(route), null)
  }
})
