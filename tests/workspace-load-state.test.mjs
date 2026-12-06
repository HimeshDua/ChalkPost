import assert from 'node:assert/strict'
import test from 'node:test'
import { workspaceFailure, workspaceLayout, showOfflineSurface } from '../src/app/workspace-load-state.ts'

test('classifies the missing summaries view without passing database details to the UI', () => {
  assert.equal(workspaceFailure({ code: 'PGRST205', message: "Could not find the table 'public.test_summaries' in the schema cache" }), 'schema')
  assert.equal(workspaceFailure(new Error('Failed to fetch')), 'network')
  assert.equal(workspaceFailure({ code: '42501' }), 'access')
  assert.equal(workspaceFailure({ code: 'PGRST301' }), 'access')
  assert.equal(workspaceFailure({ status: 403 }), 'access')
  assert.equal(workspaceFailure(null), 'unknown')
})

test('selects the loading layout for each classroom destination', () => {
  for (const [path, expected] of Object.entries({
    '/tests': 'tests', '/tests/new?copy=demo': 'editor', '/tests/id/edit': 'editor',
    '/tests/id/review': 'metrics', '/classes': 'classes', '/classes/id': 'metrics',
    '/students/id': 'progress', '/my-progress': 'progress', '/my-tests': 'metrics',
    '/my-tests/id': 'submission', '/library': 'library', '/providers': 'providers', '/profile': 'profile',
  })) assert.equal(workspaceLayout(path), expected, path)
})

test('requires successful revalidation after losing connectivity and never reopens a revoked snapshot', () => {
  for (const reason of ['network', 'schema', 'unknown', null]) {
    assert.equal(showOfflineSurface(true, reason, true), true)
  }
  assert.equal(showOfflineSurface(false, null, false), true)
  assert.equal(showOfflineSurface(false, 'access', true), false)
  assert.equal(showOfflineSurface(true, null, false), false)
  assert.equal(showOfflineSurface(true, 'schema', false), false)
})
