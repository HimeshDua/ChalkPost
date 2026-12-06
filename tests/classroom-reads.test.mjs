import assert from 'node:assert/strict'
import test from 'node:test'
import { createClient } from '@supabase/supabase-js'
import { loadAssignments, loadClassroom } from '../src/data/classroom-reads.ts'
import { assignmentScope } from '../src/data/assignment-scope.ts'

const id = '10000000-0000-4000-8000-000000000001'
function fixture() {
  const requests = []
  const client = createClient('https://example.invalid', 'test', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: async input => {
      requests.push(new URL(input))
      return Response.json([])
    } },
  })
  return { client, requests }
}

test('login fetches summaries and only personal marks', async () => {
  const { client, requests } = fixture()
  await loadClassroom(client, new AbortController().signal, id)
  assert.deepEqual(requests.map(url => url.pathname.split('/').pop()).sort(),
    ['assignments', 'classes', 'memberships', 'profiles', 'test_summaries'])
  assert.equal(requests.find(url => url.pathname.endsWith('/assignments')).searchParams.get('student_id'), 'eq.' + id)
})

test('detail reads filter by class, student or test on the server', async () => {
  const { client, requests } = fixture()
  for (const [path, field] of [['/classes/' + id, 'tests.class_id'], ['/students/' + id, 'student_id'], ['/tests/' + id + '/review', 'test_id']]) {
    await loadAssignments(client, new AbortController().signal, assignmentScope(path))
    const query = requests.at(-1).searchParams
    assert.equal(query.get(field), 'eq.' + id)
    if (field === 'tests.class_id') assert.match(query.get('select'), /tests!inner/)
  }
  for (const path of ['/classes', '/tests', '/tests/new', '/tests/' + id + '/edit', '/my-tests', '/students/invalid']) {
    assert.equal(assignmentScope(path), '')
  }
})
