import { z } from 'zod'

export const modelInfoSchema = z.object({
  id: z.string().min(1),
  context: z.number().int().positive(),
  output: z.number().int().positive(),
  recommended: z.boolean(),
  estimated: z.boolean(),
})
export type ModelInfo = z.infer<typeof modelInfoSchema>

export function preferredModel(models: string[], info: ModelInfo[], current = '', saved = '') {
  if (models.includes(current)) return current
  if (models.includes(saved)) return saved
  return info.find((item) => item.recommended && models.includes(item.id))?.id ?? models[0] ?? ''
}

export function modelOptions(models: string[], info: ModelInfo[]) {
  const recommended = new Set(info.filter((item) => item.recommended).map((item) => item.id))
  return models
    .map((id) => ({ id, name: id + (recommended.has(id) ? ' (Recommended)' : '') }))
    .sort((a, b) => Number(recommended.has(b.id)) - Number(recommended.has(a.id)))
}

export function tokenLimit(value: number) {
  return new Intl.NumberFormat('en-US').format(value)
}
