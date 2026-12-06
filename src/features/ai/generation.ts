import { z } from 'zod'
import { testLimits } from '../tests/validation.ts'
export const kinds = {
  mcq: 'Multiple choice',
  short: 'Short answer',
  long: 'Long answer',
  numerical: 'Numerical',
}
export const batch = z.object({
  questions: z.array(z.string().trim().min(1).max(testLimits.question)).min(1).max(10),
})
export function requestedCount(text: string, remaining: number) {
  return /^\d{1,3}$/.test(text) && Number(text) > 0 && Number(text) <= remaining ? Number(text) : 0
}
export function uniqueQuestions(existing: string[], incoming: string[]) {
  const normalize = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ')
  const seen = new Set(existing.map(normalize))
  return incoming.filter((text) => {
    const key = normalize(text)
    if (!key || seen.has(key)) return false
    seen.add(key)
    return true
  })
}
export function hints(items: string[]) {
  const result: string[] = []
  let bytes = 0
  for (const item of items.slice(-100).reverse()) {
    const hint = Array.from(item).slice(0, 100).join('')
    bytes += new TextEncoder().encode(JSON.stringify(hint)).length
    if (bytes > 42000) break
    result.push(hint)
  }
  return result
}
export async function generateBatches(options: {
  total: number
  existing: string[]
  completed: string[]
  signal: AbortSignal
  request: (count: number, exclude: string[]) => Promise<string[]>
  accept: (all: string[], fresh: string[]) => void
}) {
  let result = [...options.completed]
  while (result.length < options.total && !options.signal.aborted) {
    const count = Math.min(10, options.total - result.length)
    const previous = [...options.existing, ...result]
    const incoming = await options.request(count, hints(previous))
    if (options.signal.aborted) return
    const fresh = uniqueQuestions(previous, incoming).slice(0, count)
    if (!fresh.length) throw Error('Only duplicates came back. Try a more specific topic.')
    result = [...result, ...fresh]
    options.accept(result, fresh)
    if (fresh.length < count)
      throw Error(
        'Fewer unique questions came back than requested. Review these or continue generating.',
      )
  }
}
