import { instruction, outputSchema, PublicError } from './core.ts'
import type { Generation } from './core.ts'

type Excerpt = { title: string; text: string }
type Limits = { context: number; output: number }
const encoder = new TextEncoder()
const bytes = (text: string) => encoder.encode(text).length
// One token per UTF-8 byte is deliberately conservative across provider tokenizers.
// Keep room for role delimiters, provider framing and a tokenizer safety margin.
const framing = 192
const perQuestion = { mcq: 220, short: 120, long: 180, numerical: 180 }

export function planRequest(input: Generation, excerpts: Excerpt[], limits: Limits): {
  user: string
  maxTokens: number
} {
  const tooSmall = () => new PublicError(
    'This model has too little space for these questions. Request fewer questions, shorten the topic or choose a model with a larger context in AI settings.',
    422,
  )
  if (!Number.isSafeInteger(limits.context) || !Number.isSafeInteger(limits.output) ||
      limits.context < 1 || limits.output < 1) throw tooSmall()

  const sourceExcerpts: Excerpt[] = []
  const exclude: string[] = []
  const data = { topic: input.topic, guidance: input.guidance, kind: input.kind, count: input.count, exclude, sourceExcerpts }
  const serialize = () => JSON.stringify(data)
  const usesResponses = input.provider === 'grok' || input.provider === 'openai'
  const fixed = bytes(instruction) + framing + (usesResponses ? bytes(JSON.stringify(outputSchema)) : 0)
  const minimumOutput = 96 + input.count * (input.kind === 'mcq' ? 120 : 72)
  // Question-only responses need much less than a model's entire output allowance.
  const reasoningRoom = Math.min(4096, Math.max(0, Math.floor((limits.context - 4096) / 8)))
  const desiredOutput = 192 + input.count * perQuestion[input.kind] + reasoningRoom
  const maxTokens = Math.min(limits.output, desiredOutput, limits.context - fixed - bytes(serialize()) - 512)
  if (maxTokens < minimumOutput) throw tooSmall()
  const userBudget = limits.context - fixed - maxTokens

  // Reserve most remaining room for teaching material. Exclusions are hints here,
  // and the full original exclusions are still checked when parsing the answer.
  const exclusionBudget = Math.floor((userBudget - bytes(serialize())) / 5)
  const emptyBytes = bytes(serialize())
  for (const question of input.exclude) {
    exclude.push(question)
    if (bytes(serialize()) - emptyBytes > exclusionBudget) {
      exclude.pop()
      continue
    }
  }

  for (const excerpt of excerpts) {
    if (!excerpt.text.trim()) continue
    const row = { title: Array.from(excerpt.title).slice(0, 120).join(''), text: '' }
    sourceExcerpts.push(row)
    const original = excerpt.text.trim()
    let points = Array.from(original)
    row.text = original
    if (bytes(serialize()) > userBudget) {
      // Excerpts are ranked by topic, but a match can sit near a passage's end.
      // Keep the matching section when a small model needs a shorter passage.
      const lower = original.toLocaleLowerCase()
      const terms = input.topic.toLocaleLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? []
      const matches = terms.map(term => lower.indexOf(term)).filter(index => index >= 0)
      if (matches.length) {
        const match = Math.min(...matches)
        const pointIndex = Array.from(original.slice(0, match)).length
        points = points.slice(Math.max(0, pointIndex - 80))
      }
    }
    let low = 0
    let high = points.length
    // Measure the serialized form so quotes, controls and multibyte text count.
    while (low < high) {
      const middle = Math.ceil((low + high) / 2)
      row.text = points.slice(0, middle).join('')
      if (bytes(serialize()) <= userBudget) low = middle
      else high = middle - 1
    }
    row.text = points.slice(0, low).join('').trim()
    if (!row.text) sourceExcerpts.pop()
    if (low < points.length) break
  }
  if (!sourceExcerpts.length || bytes(serialize()) > userBudget) throw tooSmall()
  return { user: serialize(), maxTokens }
}
