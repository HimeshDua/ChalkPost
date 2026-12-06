import { z } from 'zod'

export const libraryLimit = 10 * 1024 * 1024
export const sourceKinds = ['pdf', 'text', 'notes', 'past_paper', 'test'] as const
export type SourceKind = (typeof sourceKinds)[number]
const visible = /[\p{L}\p{N}\p{P}\p{S}]/u
const controls = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u

export function libraryTitle(maximum: number) {
  return z
    .string()
    .trim()
    .min(1, 'Enter a name.')
    .max(maximum, `Use ${maximum} characters or fewer.`)
    .refine((value) => visible.test(value), 'Enter readable text.')
    .refine(
      (value) => !controls.test(value) && !/[\r\n\t]/u.test(value),
      'Use one line without control characters.',
    )
}

export const sourceSchema = z.object({
  title: libraryTitle(160),
  kind: z.enum(sourceKinds),
  content: z
    .string()
    .trim()
    .min(1, 'Add some text.')
    .refine((value) => visible.test(value), 'Add readable text.')
    .refine((value) => !controls.test(value), 'Remove unsupported control characters.'),
})

export function chargedBytes(content: string, originalBytes = 0) {
  return Math.max(new TextEncoder().encode(content).length, originalBytes)
}

export function formatBytes(bytes: number) {
  if (bytes === 0) return '0 KB'
  return bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.ceil(bytes / 1024))} KB`
}

export function checkCapacity(content: string, remaining: number, originalBytes = 0) {
  const bytes = chargedBytes(content, originalBytes)
  if (bytes > libraryLimit)
    throw new Error(
      'This source exceeds the 10 MB subject limit. Split it into smaller files or text sections.',
    )
  if (bytes > remaining)
    throw new Error(
      'This subject has too little space. Remove an unused source or use a smaller file.',
    )
  return bytes
}
