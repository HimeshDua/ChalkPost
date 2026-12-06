import { test, beforeEach } from 'node:test'
import { equal, deepEqual } from 'node:assert/strict'
import { offlineClassroomEnabled, enableOfflineClassroom, updateOfflineClassroom, readOfflineClassroom, clearOfflineClassroom, offlineClassroomTTL, reconcileOfflineClassroomScope, subscribeOfflineClassroom, subscribeSavedClassroom } from '../src/offline/classroom-cache.ts'

const values = new Map()
beforeEach(() => {
  values.clear()
  globalThis.localStorage = {
    get length() { return values.size },
    key: index => [...values.keys()][index] ?? null,
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  }
})

function fixture(role = 'student') {
  const test = {
    id: 'test', class_id: 'class', title: 'Waves', subject: 'Physics', revision: 1,
    max_marks: 20, attempt_count: null, created_at: '2026-12-06T00:00:00Z',
    created_by: 'teacher', published_at: '2026-12-06T00:00:00Z',
    recipient_count: 2, pending_count: 1, assignment_count: 2, reviewed_count: 1,
    questions: [{ text: 'PRIVATE QUESTION' }], draft_student_ids: ['other'], api_key: 'SECRET KEY',
  }
  const assignment = {
    test_id: 'test', student_id: 'me', submitted_marks: 10, approved_marks: null,
    submitted_at: null, approved_at: null, absent_at: null,
    group_id: null, group_label: null, group_kind: null,
  }
  return {
    classes: [{ id: 'class', name: 'Physics', avatar_key: 'orbit' }, { id: 'outside', name: 'Hidden' }],
    memberships: [
      { class_id: 'class', user_id: 'me', role, display_name: 'Me', username: 'PRIVATE EMAIL' },
      { class_id: 'class', user_id: 'other', role: 'student', display_name: 'Another student' },
    ],
    profiles: [{ user_id: 'other', display_name: 'Private profile', avatar_key: 'dot', email: 'PRIVATE EMAIL' }],
    tests: [test, { ...test, id: 'other-test' }, { ...test, id: 'hidden', class_id: 'outside' }],
    assignments: [assignment, { ...assignment, student_id: 'other' }],
    logins: [{ username: 'PRIVATE EMAIL', password: 'SECRET PASSWORD' }],
  }
}

function snapshotKey() { return [...values.keys()].find(key => key.endsWith(':snapshot')) }

test('cache requires explicit opt-in and isolates accounts', () => {
  equal(updateOfflineClassroom('me', fixture()), false)
  equal(readOfflineClassroom('me'), null)
  equal(enableOfflineClassroom('me', fixture()), true)
  equal(offlineClassroomEnabled('me'), true)
  equal(readOfflineClassroom('someone-else'), null)
  const stored = readOfflineClassroom('me')
  deepEqual(stored.classes.map(group => group.id), ['class'])
  deepEqual(stored.memberships.map(member => member.user_id), ['me'])
  deepEqual(stored.assignments.map(item => item.student_id), ['me'])
  deepEqual(stored.tests.map(item => item.id), ['test'])
  deepEqual(stored.profiles, [])
})

test('allowlist excludes credentials, emails, questions, profiles and unknown fields', () => {
  enableOfflineClassroom('me', fixture('teacher'))
  const raw = values.get(snapshotKey())
  for (const secret of ['PRIVATE', 'SECRET', 'questions', 'draft_student_ids', 'api_key', 'logins', 'username', 'email']) {
    equal(raw.includes(secret), false, secret)
  }
  const stored = readOfflineClassroom('me')
  equal(stored.memberships.length, 2)
  equal(stored.assignments.length, 2)
  deepEqual(stored.tests.map(item => item.id), ['test', 'other-test'])
})

test('expired, future, mismatched, malformed and old-version snapshots are removed', () => {
  for (const mutate of [
    snapshot => { snapshot.savedAt = Date.now() - offlineClassroomTTL },
    snapshot => { snapshot.savedAt = Date.now() + 60_000 },
    snapshot => { snapshot.userId = 'other' },
    snapshot => { snapshot.version = 0 },
    snapshot => { snapshot.data.tests[0].max_marks = 'twenty' },
  ]) {
    enableOfflineClassroom('me', fixture())
    const key = snapshotKey()
    const snapshot = JSON.parse(values.get(key))
    mutate(snapshot)
    values.set(key, JSON.stringify(snapshot))
    equal(readOfflineClassroom('me'), null)
    equal(values.has(key), false)
  }
  enableOfflineClassroom('me', fixture())
  values.set(snapshotKey(), '{broken')
  equal(readOfflineClassroom('me'), null)
})

test('removal clears only this account and disables future writes', () => {
  enableOfflineClassroom('me', fixture())
  enableOfflineClassroom('other')
  values.set('chalkpost:offline-library:me:item', 'saved library copy')
  values.set('chalkpost:offline-library:other:item', 'another account')
  equal(clearOfflineClassroom('me'), true)
  equal(readOfflineClassroom('me'), null)
  equal(offlineClassroomEnabled('me'), false)
  equal(offlineClassroomEnabled('other'), true)
  equal(values.has('chalkpost:offline-library:me:item'), false)
  equal(values.has('chalkpost:offline-library:other:item'), true)
  equal(updateOfflineClassroom('me', fixture()), false)
})

test('invalid, excessive and unavailable storage fail safely without opt-in', () => {
  equal(enableOfflineClassroom('me', { ...fixture(), memberships: [] }), false)
  equal(offlineClassroomEnabled('me'), false)
  equal(enableOfflineClassroom('me', { ...fixture(), tests: Array(5001).fill(fixture().tests[0]) }), false)
  globalThis.localStorage = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('full') }, removeItem() { throw new Error('blocked') } }
  equal(enableOfflineClassroom('me', fixture()), false)
  equal(updateOfflineClassroom('me', fixture()), false)
  equal(readOfflineClassroom('me'), null)
  equal(clearOfflineClassroom('me'), false)
})

test('a fresh snapshot with no account membership discards old classroom data', () => {
  enableOfflineClassroom('me', fixture())
  equal(updateOfflineClassroom('me', { ...fixture(), memberships: [] }), false)
  equal(readOfflineClassroom('me'), null)
})

test('bounded storage rejects oversized valid snapshots', () => {
  const data = fixture('teacher')
  data.tests = Array.from({ length: 2_000 }, (_, index) => ({ ...data.tests[0], id: `test-${index}`, title: 'x'.repeat(500) }))
  equal(enableOfflineClassroom('me', data), false)
  equal(offlineClassroomEnabled('me'), false)
  equal(readOfflineClassroom('me'), null)
})

test('purge announces the exact account for other offline stores', () => {
  enableOfflineClassroom('me', fixture())
  const events = []
  globalThis.window = { dispatchEvent: event => events.push(event) }
  try {
    clearOfflineClassroom('me')
    equal(events[0].type, 'chalkpost:offline-cleared')
    equal(events[0].detail, 'me')
  } finally { delete globalThis.window }
})

test('teacher demotion revokes consent and library copies after snapshot expiry', () => {
  enableOfflineClassroom('me', fixture('teacher'))
  enableOfflineClassroom('other')
  values.set('chalkpost:offline-library:me:source', 'private notes')
  values.set('chalkpost:offline-library:other:source', 'other account notes')
  const key = snapshotKey()
  const old = JSON.parse(values.get(key))
  old.savedAt = Date.now() - offlineClassroomTTL
  values.set(key, JSON.stringify(old))
  equal(readOfflineClassroom('me'), null)
  equal(reconcileOfflineClassroomScope('me', fixture('student').memberships), false)
  equal(offlineClassroomEnabled('me'), false)
  equal(values.has('chalkpost:offline-library:me:source'), false)
  equal(values.has('chalkpost:offline-library:other:source'), true)
  equal(offlineClassroomEnabled('other'), true)
})

test('fresh empty memberships and class/role additions require consent again', () => {
  for (const memberships of [[], [
    ...fixture().memberships,
    { class_id: 'new-class', user_id: 'me', role: 'teacher', display_name: 'Me' },
  ], fixture('teacher').memberships]) {
    enableOfflineClassroom('me', fixture())
    values.set('chalkpost:offline-library:me:source', 'notes')
    equal(reconcileOfflineClassroomScope('me', memberships), false)
    equal(readOfflineClassroom('me'), null)
    equal(offlineClassroomEnabled('me'), false)
    equal(values.has('chalkpost:offline-library:me:source'), false)
  }
})

test('unchanged scope and repeated revocations avoid storage writes and purge events', () => {
  enableOfflineClassroom('me', fixture('teacher'))
  const events = []
  globalThis.window = { dispatchEvent: event => events.push(event) }
  let writes = 0
  let removals = 0
  const storage = globalThis.localStorage
  const set = storage.setItem
  const remove = storage.removeItem
  storage.setItem = (...args) => { writes++; set(...args) }
  storage.removeItem = (...args) => { removals++; remove(...args) }
  try {
    equal(reconcileOfflineClassroomScope('me', fixture('teacher').memberships.reverse()), true)
    equal(writes, 0)
    equal(removals, 0)
    equal(events.length, 0)
    equal(reconcileOfflineClassroomScope('me', []), false)
    const removed = removals
    equal(events.length, 1)
    equal(reconcileOfflineClassroomScope('me', []), false)
    equal(clearOfflineClassroom('me'), true)
    equal(removals, removed)
    equal(events.length, 1)
  } finally { delete globalThis.window }
})

test('unknown legacy scope discards saved copies instead of trusting current role', () => {
  enableOfflineClassroom('me', fixture('teacher'))
  values.delete('chalkpost:offline:v1:me:scope')
  equal(reconcileOfflineClassroomScope('me', fixture('student').memberships), false)
  equal(offlineClassroomEnabled('me'), false)
})

test('consent subscriptions refresh same-tab and cross-tab controls only for this account', () => {
  globalThis.window = new EventTarget()
  const states = []
  const unsubscribe = subscribeOfflineClassroom('me', () => states.push(offlineClassroomEnabled('me')))
  try {
    enableOfflineClassroom('other')
    equal(states.length, 0)
    enableOfflineClassroom('me', fixture())
    deepEqual(states, [true])
    values.delete('chalkpost:offline:v1:me:enabled')
    const storageEvent = new Event('storage')
    Object.defineProperty(storageEvent, 'key', { value: 'chalkpost:offline:v1:me:enabled' })
    window.dispatchEvent(storageEvent)
    deepEqual(states, [true, false])
    clearOfflineClassroom('me')
    deepEqual(states, [true, false, false])
    unsubscribe()
    enableOfflineClassroom('me', fixture())
    deepEqual(states, [true, false, false])
  } finally {
    unsubscribe()
    delete globalThis.window
  }
})

test('the signed-in reader and settings invalidate on replacement, expiry and removal', () => {
  const binding = { projectUrl: 'https://project.supabase.co', origin: 'https://chalkpost.example' }
  const timers = new Map()
  globalThis.window = Object.assign(new EventTarget(), {
    setTimeout: fn => { const id = {}; timers.set(id, fn); return id },
    clearTimeout: id => timers.delete(id),
  })
  try {
    enableOfflineClassroom('me', fixture())
    const key = snapshotKey()
    const original = JSON.parse(values.get(key))
    values.set(key, JSON.stringify({ ...original, ...binding }))
    const states = []
    const read = () => states.push(readOfflineClassroom('me', binding)?.classes[0]?.name ?? null)
    const stop = subscribeSavedClassroom('me', original.savedAt + offlineClassroomTTL, read)
    const storage = () => window.dispatchEvent(Object.assign(new Event('storage'), { key }))
    read()
    values.set(key, JSON.stringify({ ...original, ...binding, projectUrl: 'https://other.supabase.co' }))
    storage()
    updateOfflineClassroom('me', fixture()) // Node has no configured project or origin.
    values.set(key, JSON.stringify({ ...original, ...binding, savedAt: Date.now() - offlineClassroomTTL }))
    for (const callback of timers.values()) callback()
    clearOfflineClassroom('me')
    stop()
    window.dispatchEvent(new Event('focus'))
    deepEqual(states, ['Physics', null, null, null, null])
    equal(timers.size, 0)
  } finally { delete globalThis.window }
})
