import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { enableOfflineClassroom, clearOfflineClassroom } from './classroom-cache.ts'
import { listOfflineLibrary, saveOfflineLibrarySource, removeOfflineLibrarySource, offlineLibraryTTL } from './library-files.ts'

class MemoryStorage {
  values = new Map()
  get length() { return this.values.size }
  key(index) { return [...this.values.keys()][index] ?? null }
  getItem(key) { return this.values.get(key) ?? null }
  setItem(key, value) { this.values.set(key, value) }
  removeItem(key) { this.values.delete(key) }
}

const source = { id: 'source-a', title: 'Motion', subject: 'Physics', content: 'Force = mass × acceleration', version: 2 }
let storage
beforeEach(() => {
  storage = new MemoryStorage()
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true })
})

test('saving needs consent and reads stay isolated by account', () => {
  assert.equal(saveOfflineLibrarySource('teacher-a', source).ok, false)
  assert.equal(enableOfflineClassroom('teacher-a'), true)
  assert.equal(enableOfflineClassroom('teacher-b'), true)
  assert.equal(saveOfflineLibrarySource('teacher-a', source).ok, true)
  assert.equal(listOfflineLibrary('teacher-a').files.length, 1)
  assert.deepEqual(listOfflineLibrary('teacher-b').files, [])
})

test('explicit saves replace a source without creating duplicates and can be removed', () => {
  enableOfflineClassroom('teacher-a')
  saveOfflineLibrarySource('teacher-a', source)
  saveOfflineLibrarySource('teacher-a', { ...source, content: 'Updated notes', version: 3 })
  const result = listOfflineLibrary('teacher-a')
  assert.equal(result.files.length, 1)
  assert.equal(result.files[0].content, 'Updated notes')
  assert.equal(removeOfflineLibrarySource('teacher-a', source.id).ok, true)
  assert.deepEqual(listOfflineLibrary('teacher-a').files, [])
})

test('expired and malformed copies never become readable', () => {
  enableOfflineClassroom('teacher-a')
  saveOfflineLibrarySource('teacher-a', source, Date.now() - offlineLibraryTTL)
  assert.deepEqual(listOfflineLibrary('teacher-a').files, [])
  const key = 'chalkpost:offline-library:teacher-a:source-a'
  storage.setItem(key, '{bad json')
  assert.deepEqual(listOfflineLibrary('teacher-a').files, [])
  assert.equal(storage.getItem(key), null)
})

test('copies with another owner or a future timestamp are rejected', () => {
  enableOfflineClassroom('teacher-a')
  saveOfflineLibrarySource('teacher-a', source)
  const key = 'chalkpost:offline-library:teacher-a:source-a'
  const raw = JSON.parse(storage.getItem(key))
  storage.setItem(key, JSON.stringify({ ...raw, userId: 'teacher-b' }))
  assert.deepEqual(listOfflineLibrary('teacher-a').files, [])
  saveOfflineLibrarySource('teacher-a', source, Date.now() + 60_000)
  assert.deepEqual(listOfflineLibrary('teacher-a').files, [])
})

test('oversized copies and account limits fail without replacing saved content', () => {
  enableOfflineClassroom('teacher-a')
  saveOfflineLibrarySource('teacher-a', source)
  assert.equal(saveOfflineLibrarySource('teacher-a', { ...source, content: 'a'.repeat(250_001) }).ok, false)
  assert.equal(listOfflineLibrary('teacher-a').files[0].content, source.content)
  for (let index = 0; index < 29; index++) saveOfflineLibrarySource('teacher-a', { ...source, id: 'copy-' + index })
  assert.equal(saveOfflineLibrarySource('teacher-a', { ...source, id: 'one-too-many' }).ok, false)
  assert.equal(listOfflineLibrary('teacher-a').files.length, 30)
})

test('clear classroom removes library copies even without a mounted reader', () => {
  enableOfflineClassroom('teacher-a')
  enableOfflineClassroom('teacher-b')
  saveOfflineLibrarySource('teacher-a', source)
  saveOfflineLibrarySource('teacher-b', source)
  assert.equal(clearOfflineClassroom('teacher-a'), true)
  assert.deepEqual(listOfflineLibrary('teacher-a').files, [])
  assert.equal(listOfflineLibrary('teacher-b').files.length, 1)
  assert.equal(storage.getItem('chalkpost:offline-library:teacher-a:source-a'), null)
})

test('serialized and aggregate size limits include escaped text', () => {
  enableOfflineClassroom('teacher-a')
  assert.equal(saveOfflineLibrarySource('teacher-a', { ...source, content: '"'.repeat(200_000) }).ok, false)
  assert.deepEqual(listOfflineLibrary('teacher-a').files, [])
  assert.equal(saveOfflineLibrarySource('teacher-a', { ...source, content: 'x'.repeat(249_000) }).ok, true)
  assert.equal(saveOfflineLibrarySource('teacher-a', { ...source, id: 'b', content: 'x'.repeat(249_000) }).ok, true)
  assert.equal(saveOfflineLibrarySource('teacher-a', { ...source, id: 'c', content: 'x'.repeat(249_000) }).ok, true)
  assert.equal(saveOfflineLibrarySource('teacher-a', { ...source, id: 'd', content: 'x'.repeat(249_000) }).ok, false)
  assert.equal(listOfflineLibrary('teacher-a').files.length, 3)
})

test('encoded account IDs and source IDs cannot cross namespaces', () => {
  enableOfflineClassroom('teacher:a/b')
  enableOfflineClassroom('teacher')
  const nested = { ...source, id: 'notes:one/two' }
  assert.equal(saveOfflineLibrarySource('teacher:a/b', nested).ok, true)
  assert.equal(listOfflineLibrary('teacher:a/b').files[0].id, nested.id)
  assert.deepEqual(listOfflineLibrary('teacher').files, [])
  clearOfflineClassroom('teacher:a/b')
  assert.equal([...storage.values.keys()].filter(key => key.startsWith('chalkpost:offline-library:')).length, 0)
})

test('blocked and full storage return friendly failures', () => {
  enableOfflineClassroom('teacher-a')
  storage.setItem = () => { throw new Error('QuotaExceededError') }
  const result = saveOfflineLibrarySource('teacher-a', source)
  assert.equal(result.ok, false)
  assert.match(result.message, /storage|space|device/i)
  storage.getItem = () => { throw new Error('SecurityError') }
  assert.equal(saveOfflineLibrarySource('teacher-a', source).ok, false)
})
