import { z } from 'zod'
import type { ClassroomData } from '../domain/classroom.ts'

export const offlineClassroomTTL = 7 * 24 * 60 * 60 * 1000
const maxCharacters = 1_000_000 // At most 2 MB of UTF-16 storage per account.
const id = z.string().min(1).max(200)
const text = z.string().max(500)
const timestamp = z.iso.datetime({ offset: true })
const count = z.number().int().nonnegative()
const marks = z.number().finite().nonnegative().nullable()

// Object schemas strip unknown fields, including questions, login details and keys.
const classroomSchema = z.object({
  classes: z.array(z.object({ id, name: text, avatar_key: z.string().max(80).nullable().optional() })).max(500),
  memberships: z.array(z.object({ class_id: id, user_id: id, role: z.enum(['teacher', 'student']), display_name: text })).max(10_000),
  tests: z.array(z.object({
    id, class_id: id, title: text, subject: text, revision: count,
    max_marks: z.number().finite().positive(), attempt_count: count.nullable(),
    created_at: timestamp, created_by: id, published_at: timestamp.nullable(),
    recipient_count: count.nullable(), pending_count: count, assignment_count: count, reviewed_count: count,
  })).max(5_000),
  assignments: z.array(z.object({
    test_id: id, student_id: id, submitted_marks: marks, approved_marks: marks,
    submitted_at: timestamp.nullable(), approved_at: timestamp.nullable(), absent_at: timestamp.nullable(),
    group_id: id.nullable(), group_label: text.nullable(), group_kind: z.enum(['group', 'team']).nullable(),
  })).max(20_000),
})

const snapshotSchema = z.object({
  version: z.literal(1), userId: id, savedAt: z.number().finite(), data: classroomSchema,
  projectUrl: z.string().optional(), origin: z.string().optional(),
})
const scopeSchema = z.object({
  version: z.literal(1), userId: id,
  memberships: z.array(z.object({ class_id: id, role: z.enum(['teacher', 'student']) })).max(500),
})

type ClassroomBinding = { projectUrl: string; origin: string }

function key(userId: string, kind: 'enabled' | 'snapshot' | 'scope') {
  return `chalkpost:offline:v1:${encodeURIComponent(userId)}:${kind}`
}

function accountKeys(userId: string) {
  const libraryPrefix = `chalkpost:offline-library:${encodeURIComponent(userId)}:`
  const own = [key(userId, 'enabled'), key(userId, 'snapshot'), key(userId, 'scope')]
    .filter(storedKey => localStorage.getItem(storedKey) !== null)
  const library = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index))
    .filter((storedKey): storedKey is string => storedKey !== null && storedKey.startsWith(libraryPrefix))
  return [...own, ...library]
}

function consentScope(userId: string, memberships: ClassroomData['memberships']) {
  const own = memberships.filter(member => member.user_id === userId)
    .map(member => ({ class_id: member.class_id, role: member.role }))
    .sort((a, b) => a.class_id.localeCompare(b.class_id) || a.role.localeCompare(b.role))
  return scopeSchema.safeParse({ version: 1, userId, memberships: own })
}

function announce(name: string, userId: string) {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(name, { detail: userId }))
}

// Fresh memberships are safe on every route; assignment snapshots remain overview-only.
// Keep this metadata after snapshot expiry so role changes still revoke library copies.
export function reconcileOfflineClassroomScope(userId: string, memberships: ClassroomData['memberships']): boolean {
  if (!offlineClassroomEnabled(userId)) return false
  try {
    const next = consentScope(userId, memberships)
    if (!next.success || !next.data.memberships.length) {
      clearOfflineClassroom(userId)
      return false
    }
    const raw = localStorage.getItem(key(userId, 'scope'))
    const previous = raw ? scopeSchema.safeParse(JSON.parse(raw)) : null
    if (previous) {
      if (!previous.success || previous.data.userId !== userId
        || JSON.stringify(previous.data) !== JSON.stringify(next.data)) {
        clearOfflineClassroom(userId)
        return false
      }
      return true
    }
    // Older consent with saved content has no trustworthy role baseline.
    if (accountKeys(userId).some(storedKey => storedKey !== key(userId, 'enabled'))) {
      clearOfflineClassroom(userId)
      return false
    }
    localStorage.setItem(key(userId, 'scope'), JSON.stringify(next.data))
    return true
  } catch {
    clearOfflineClassroom(userId)
    return false
  }
}

export function subscribeOfflineClassroom(userId: string, notify: () => void): () => void {
  function storageChanged(event: StorageEvent) {
    if (event.key === null || event.key === key(userId, 'enabled')) notify()
  }
  function consentChanged(event: Event) {
    if (event instanceof CustomEvent && event.detail === userId) notify()
  }
  window.addEventListener('storage', storageChanged)
  window.addEventListener('chalkpost:offline-cleared', consentChanged)
  window.addEventListener('chalkpost:offline-consent-changed', consentChanged)
  return () => {
    window.removeEventListener('storage', storageChanged)
    window.removeEventListener('chalkpost:offline-cleared', consentChanged)
    window.removeEventListener('chalkpost:offline-consent-changed', consentChanged)
  }
}

export function subscribeSavedClassroom(userId: string, expiresAt: number | undefined, refresh: () => void) {
  const unsubscribeConsent = subscribeOfflineClassroom(userId, refresh)
  function onStorage(event: StorageEvent) {
    if (event.key === key(userId, 'snapshot')) refresh()
  }
  function onUpdate(event: Event) {
    if (event instanceof CustomEvent && event.detail === userId) refresh()
  }
  window.addEventListener('storage', onStorage)
  window.addEventListener('chalkpost:offline-snapshot-updated', onUpdate)
  window.addEventListener('focus', refresh)
  const timer = expiresAt === undefined ? undefined : window.setTimeout(refresh, Math.max(1, expiresAt - Date.now()))
  return () => {
    unsubscribeConsent()
    window.removeEventListener('storage', onStorage)
    window.removeEventListener('chalkpost:offline-snapshot-updated', onUpdate)
    window.removeEventListener('focus', refresh)
    window.clearTimeout(timer)
  }
}

function sanitize(userId: string, input: unknown): ClassroomData | null {
  const parsed = classroomSchema.safeParse(input)
  if (!parsed.success) return null
  const data = parsed.data
  const own = data.memberships.filter(member => member.user_id === userId)
  if (!own.length) return null
  const classIds = new Set(own.map(member => member.class_id))
  const teaching = new Set(own.filter(member => member.role === 'teacher').map(member => member.class_id))
  const assigned = new Set(data.assignments.filter(item => item.student_id === userId).map(item => item.test_id))
  const tests = data.tests.filter(test => classIds.has(test.class_id)
    && (teaching.has(test.class_id) || (test.published_at !== null && assigned.has(test.id))))
  const testClasses = new Map(tests.map(test => [test.id, test.class_id]))
  return {
    classes: data.classes.filter(group => classIds.has(group.id)),
    memberships: data.memberships.filter(member => classIds.has(member.class_id)
      && (teaching.has(member.class_id) || member.user_id === userId)),
    profiles: [],
    tests,
    assignments: data.assignments.filter(item => {
      const classId = testClasses.get(item.test_id)
      return classId !== undefined && (teaching.has(classId) || item.student_id === userId)
    }),
  }
}

export function offlineClassroomEnabled(userId: string): boolean {
  try { return Boolean(userId) && localStorage.getItem(key(userId, 'enabled')) === 'yes' }
  catch { return false }
}

export function readOfflineClassroom(userId: string, binding?: ClassroomBinding): ClassroomData | null {
  return readOfflineClassroomSnapshot(userId, binding)?.data ?? null
}

export function readOfflineClassroomSnapshot(userId: string, binding?: ClassroomBinding) {
  if (!offlineClassroomEnabled(userId)) return null
  try {
    const raw = localStorage.getItem(key(userId, 'snapshot'))
    if (!raw) return null
    if (raw.length > maxCharacters) throw new Error('Snapshot too large')
    const parsed = snapshotSchema.safeParse(JSON.parse(raw))
    if (!parsed.success || parsed.data.userId !== userId || parsed.data.savedAt > Date.now()
      || Date.now() - parsed.data.savedAt >= offlineClassroomTTL) throw new Error('Snapshot expired or invalid')
    if (binding && (parsed.data.projectUrl !== binding.projectUrl || parsed.data.origin !== binding.origin)) return null
    const data = sanitize(userId, parsed.data.data)
    if (!data) throw new Error('Invalid classroom scope')
    return { data, expiresAt: parsed.data.savedAt + offlineClassroomTTL }
  } catch {
    try { localStorage.removeItem(key(userId, 'snapshot')) } catch { /* Storage may be blocked. */ }
    return null
  }
}

// Call only with a fresh, scope-filtered overview; detail assignment sets are incomplete.
export function updateOfflineClassroom(userId: string, data: ClassroomData): boolean {
  if (!reconcileOfflineClassroomScope(userId, data.memberships)) return false
  try {
    const sanitized = sanitize(userId, data)
    if (!sanitized) {
      localStorage.removeItem(key(userId, 'snapshot'))
      return false
    }
    const projectUrl = import.meta.env?.VITE_SUPABASE_URL?.replace(/\/$/, '')
    const origin = typeof window !== 'undefined' ? window.location?.origin : undefined
    const raw = JSON.stringify({ version: 1, userId, savedAt: Date.now(), data: sanitized, projectUrl, origin })
    if (raw.length > maxCharacters) return false
    localStorage.setItem(key(userId, 'snapshot'), raw)
    announce('chalkpost:offline-snapshot-updated', userId)
    return true
  } catch { return false }
}

export function enableOfflineClassroom(userId: string, data?: ClassroomData): boolean {
  if (!userId) return false
  try {
    const scope = data ? consentScope(userId, data.memberships) : null
    if (scope && (!scope.success || !scope.data.memberships.length)) return false
    if (scope?.success) localStorage.setItem(key(userId, 'scope'), JSON.stringify(scope.data))
    localStorage.setItem(key(userId, 'enabled'), 'yes')
    if (data && !updateOfflineClassroom(userId, data)) {
      clearOfflineClassroom(userId)
      return false
    }
    announce('chalkpost:offline-consent-changed', userId)
    return true
  } catch { return false }
}

export function clearOfflineClassroom(userId: string): boolean {
  try {
    const keys = accountKeys(userId)
    for (const storedKey of keys) localStorage.removeItem(storedKey)
    if (keys.length) announce('chalkpost:offline-cleared', userId)
    return true
  } catch { return false }
}
