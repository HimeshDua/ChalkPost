import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readPersistedClassroom } from '../src/offline/persisted-reader.ts'
import { offlineClassroomTTL } from '../src/offline/classroom-cache.ts'

const project = 'https://project.supabase.co'
const origin = 'https://chalkpost.example'
const authKey = 'sb-project-auth-token'
const snapshotKey = 'chalkpost:offline:v1:me:snapshot'
const enabledKey = 'chalkpost:offline:v1:me:enabled'
let values
let reads
function session(userId = 'me', issuer = project + '/auth/v1', app_metadata = {}) {
  const expires_at = Math.floor(Date.now() / 1000) - 60
  const claims = Buffer.from(JSON.stringify({ sub: userId, iss: issuer, role: 'authenticated', app_metadata, exp: expires_at })).toString('base64url')
  return { user: { id: userId }, access_token: `header.${claims}.signature`, refresh_token: 'persisted-refresh', token_type: 'bearer', expires_at }
}
function snapshot() {
  return { version: 1, userId: 'me', savedAt: Date.now(), projectUrl: project, origin,
    data: { classes: [{ id: 'class', name: 'Saved class' }], memberships: [{ class_id: 'class', user_id: 'me', role: 'student', display_name: 'Me' }], tests: [], assignments: [] } }
}
beforeEach(() => {
  reads = []
  values = new Map([[authKey, JSON.stringify(session())], [snapshotKey, JSON.stringify(snapshot())], [enabledKey, 'yes']])
  globalThis.localStorage = {
    getItem: key => { reads.push(key); return values.get(key) ?? null },
    removeItem: key => values.delete(key),
    get length() { throw new Error('Recovery must not enumerate storage') },
    key() { throw new Error('Recovery must not enumerate storage') },
  }
})

test('expired persisted session opens only its bound opted-in snapshot without returning credentials', () => {
  const result = readPersistedClassroom(project + '/', origin)
  assert.equal(result.userId, 'me')
  assert.equal(result.data.classes[0].name, 'Saved class')
  assert.ok(result.expiresAt > Date.now())
  assert.deepEqual(Object.keys(result).sort(), ['data', 'expiresAt', 'userId'])
  assert.deepEqual(reads, [authKey, enabledKey, snapshotKey])
})

test('missing current-project session never discovers another account or reads a snapshot', () => {
  values.delete(authKey)
  values.set('sb-other-auth-token', JSON.stringify(session()))
  assert.equal(readPersistedClassroom(project, origin), null)
  assert.deepEqual(reads, [authKey])
})

test('legacy, other-project, other-origin, wrong-user and expired snapshots fail closed', () => {
  for (const mutate of [
    value => { delete value.projectUrl; delete value.origin },
    value => { value.projectUrl = 'https://other.supabase.co' },
    value => { value.origin = 'https://other.example' },
    value => { value.userId = 'other' },
    value => { value.savedAt = Date.now() - offlineClassroomTTL },
  ]) {
    const value = snapshot(); mutate(value)
    values.set(snapshotKey, JSON.stringify(value))
    assert.equal(readPersistedClassroom(project, origin), null)
  }
})

test('sign-out, withdrawn consent, malformed records and mismatched token identity cannot restore data', () => {
  for (const value of [null, {}, { ...session(), refresh_token: '' },
    { ...session(), access_token: 'invalid' },
    { ...session(), user: { id: 'other' } }, session('me', 'https://other.supabase.co/auth/v1')]) {
    values.set(authKey, JSON.stringify(value))
    assert.equal(readPersistedClassroom(project, origin), null)
  }
  values.set(authKey, JSON.stringify(session()))
  values.delete(enabledKey)
  assert.equal(readPersistedClassroom(project, origin), null)
})

test('unavailable storage and missing configuration are recoverable', () => {
  globalThis.localStorage = { getItem() { throw new Error('blocked') } }
  assert.equal(readPersistedClassroom(project, origin), null)
  assert.equal(readPersistedClassroom(undefined, origin), null)
  assert.equal(readPersistedClassroom(project, ''), null)
})

test('a super admin session never restores an older classroom copy', () => {
  for (const stored of [
    session('me', project + '/auth/v1', { chalkpost_role: 'super_admin' }),
    { ...session(), user: { id: 'me', app_metadata: { chalkpost_role: 'super_admin' } } },
  ]) {
    values.set(authKey, JSON.stringify(stored))
    assert.equal(readPersistedClassroom(project, origin), null)
  }
  assert.ok(!reads.includes(snapshotKey))
})
