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
  maximum: z.string().max(32),
  questions: z.array(editorQuestionSchema).min(1).max(100),
  requestedCount: z.number().int().nullable(),
  audience: z.enum(['class', 'selected']),
  selected: z.array(z.string()).max(10000),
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

// Access storage inside the guarded operations, since its getter can also throw.
export const localRecoveryStorage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> = {
  getItem: key => window.localStorage.getItem(key),
  setItem: (key, value) => window.localStorage.setItem(key, value),
  removeItem: key => window.localStorage.removeItem(key),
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
