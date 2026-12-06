import { z } from 'zod'

export const editorQuestionSchema = z.object({
  id: z.number().int().nonnegative(),
  text: z.string().max(4000),
  kind: z.enum(['mcq', 'short', 'long', 'numerical']),
  options: z.array(z.string().max(4000)).length(4),
})

export const editorRecoverySchema = z.object({
  id: z.string().nullable(),
  title: z.string().max(160),
  subject: z.string().max(80),
  classId: z.string(),
  batchIds: z.array(z.string()).max(500).optional(),
  batchNotice: z.string().max(100000).optional(),
  maximum: z.string().max(32),
  questions: z.array(editorQuestionSchema).min(1).max(100),
  requestedCount: z.number().int().nullable(),
  audience: z.enum(['class', 'selected']),
  selected: z.array(z.string()).max(10000),
  revision: z.number().int().positive().nullable().default(null),
  expectedRecipients: z.array(z.string()).nullable().default(null),
})

export const generationRecoverySchema = z.object({
  subject: z.string(),
  subjectKey: z.string(),
  sourceIds: z.array(z.string()).max(100),
  model: z.string(),
  kind: z.string(),
  topic: z.string().max(500),
  guidance: z.string().max(500),
  count: z.string().max(3),
  items: z.array(z.string().max(4000)).max(100),
  chosen: z.array(z.string().max(4000)).max(100),
})

export function recoveryKey(userId: string, editor: string) {
  return `chalkpost:editor:${encodeURIComponent(userId)}:${encodeURIComponent(editor)}`
}

// A tab owns its active edits. Keep the most recent device copy for reopening
// after the tab closes, and never clear a different tab's newer backup.
type RecoveryStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
export function tabRecoveryStorage(tab: RecoveryStorage, device: RecoveryStorage): RecoveryStorage {
  return {
    getItem(key) {
      const current = tab.getItem(key)
      if (current !== null) return current
      const backup = device.getItem(key)
      if (backup !== null) tab.setItem(key, backup)
      return backup
    },
    setItem(key, value) {
      tab.setItem(key, value)
      device.setItem(key, value)
    },
    removeItem(key) {
      const current = tab.getItem(key)
      if (current !== null && device.getItem(key) === current) device.removeItem(key)
      tab.removeItem(key)
    },
  }
}

// Resolve browser storage inside the guarded operations in case access is blocked.
const browserStorage = () => tabRecoveryStorage(window.sessionStorage, window.localStorage)
export const localRecoveryStorage: RecoveryStorage = {
  getItem: key => browserStorage().getItem(key),
  setItem: (key, value) => browserStorage().setItem(key, value),
  removeItem: key => browserStorage().removeItem(key),
}

export function readRecovery<T>(storage: Pick<Storage, 'getItem'>, key: string, schema: z.ZodType<T>): T | null {
  try {
    const raw = storage.getItem(key)
    if (!raw || raw.length > 2_000_000) return null
    const envelope = z.object({ savedAt: z.number(), value: schema }).safeParse(JSON.parse(raw))
    if (!envelope.success || Date.now() - envelope.data.savedAt > 7 * 24 * 60 * 60 * 1000) return null
    return envelope.data.value
  } catch {
    return null
  }
}

export function writeRecovery(storage: Pick<Storage, 'setItem'>, key: string, value: unknown) {
  try {
    storage.setItem(key, JSON.stringify({ savedAt: Date.now(), value }))
    return true
  } catch {
    return false
  }
}

export function clearRecovery(storage: Pick<Storage, 'removeItem'>, key: string) {
  try { storage.removeItem(key) } catch { /* Editing remains available when storage is blocked. */ }
}

// Remove the signed-out account's editor and generation recovery on this device.
export function clearDeviceEditorRecovery(userId: string) {
  if (!userId) return
  const prefix = recoveryKey(userId, '')
  for (const name of ['sessionStorage', 'localStorage'] as const) {
    try {
      const storage = window[name]
      for (let i = storage.length - 1; i >= 0; i--) {
        const key = storage.key(i)
        if (key?.startsWith(prefix)) storage.removeItem(key)
      }
    } catch { /* Each storage area can be blocked independently. */ }
  }
}
