import { z } from 'zod'
import { offlineClassroomEnabled } from './classroom-cache.ts'

export const offlineLibraryTTL = 7 * 24 * 60 * 60 * 1000
const maxFiles = 30
const maxCharacters = 750_000 // At most 1.5 MB of UTF-16 text per account.
const sourceSchema = z.object({
  id: z.string().min(1).max(200),
  title: z.string().min(1).max(160),
  subject: z.string().min(1).max(500),
  content: z.string().min(1).max(250_000),
  version: z.number().int().positive(),
})
const copySchema = sourceSchema.extend({
  formatVersion: z.literal(1), userId: z.string().min(1).max(200), savedAt: z.number().finite(),
})
export type OfflineLibrarySource = z.infer<typeof sourceSchema>
export type OfflineLibraryCopy = z.infer<typeof copySchema>
type WriteResult = { ok: true } | { ok: false; message: string }
type ReadResult = { ok: true; files: OfflineLibraryCopy[] } | { ok: false; files: OfflineLibraryCopy[]; message: string }
const consentMessage = 'Enable offline reading in Profile on your personal device first.'
const storageMessage = 'Device storage is unavailable or full. Free some space or remove an offline copy, then try again.'
const prefix = (userId: string) => `chalkpost:offline-library:${encodeURIComponent(userId)}:`
const key = (userId: string, sourceId: string) => prefix(userId) + encodeURIComponent(sourceId)

export function listOfflineLibrary(userId: string, now = Date.now()): ReadResult {
  if (!offlineClassroomEnabled(userId)) return { ok: false, files: [], message: consentMessage }
  try {
    const keys = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index))
      .filter((storedKey): storedKey is string => storedKey !== null && storedKey.startsWith(prefix(userId)))
    const files: OfflineLibraryCopy[] = []
    let characters = 0
    for (const storedKey of keys) {
      const raw = localStorage.getItem(storedKey)
      let copy: OfflineLibraryCopy | null = null
      if (raw && raw.length <= 260_000) {
        try {
          const parsed = copySchema.safeParse(JSON.parse(raw))
          if (parsed.success && parsed.data.userId === userId && key(userId, parsed.data.id) === storedKey
            && parsed.data.savedAt <= now && now - parsed.data.savedAt < offlineLibraryTTL) copy = parsed.data
        } catch { /* An invalid copy cannot be displayed. */ }
      }
      if (!copy || files.length >= maxFiles || characters + (raw?.length ?? 0) > maxCharacters) {
        localStorage.removeItem(storedKey)
        continue
      }
      characters += raw?.length ?? 0
      files.push(copy)
    }
    return { ok: true, files: files.sort((a, b) => b.savedAt - a.savedAt || a.id.localeCompare(b.id)) }
  } catch { return { ok: false, files: [], message: storageMessage } }
}

export function saveOfflineLibrarySource(userId: string, source: OfflineLibrarySource, now = Date.now()): WriteResult {
  if (!offlineClassroomEnabled(userId)) return { ok: false, message: consentMessage }
  const parsed = copySchema.safeParse({ ...source, formatVersion: 1, userId, savedAt: now })
  if (!parsed.success) return { ok: false, message: 'This source is too large for offline reading. Save a shorter source instead.' }
  try {
    const current = listOfflineLibrary(userId, now)
    if (!current.ok) return current
    const others = current.files.filter(file => file.id !== source.id)
    const raw = JSON.stringify(parsed.data)
    if (raw.length > 260_000) return { ok: false, message: 'This source is too large for offline reading. Save a shorter source instead.' }
    if (others.length >= maxFiles || raw.length + others.reduce((total, file) => total + JSON.stringify(file).length, 0) > maxCharacters) {
      return { ok: false, message: 'Offline storage is full. Remove an offline copy before saving another source.' }
    }
    localStorage.setItem(key(userId, source.id), raw)
    return { ok: true }
  } catch { return { ok: false, message: storageMessage } }
}

export function removeOfflineLibrarySource(userId: string, sourceId: string): WriteResult {
  try {
    localStorage.removeItem(key(userId, sourceId))
    return { ok: true }
  } catch { return { ok: false, message: storageMessage } }
}
