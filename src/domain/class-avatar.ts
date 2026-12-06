export const classEmblems = [
  { key: 'summit', label: 'Summit' },
  { key: 'orbit', label: 'Orbit' },
  { key: 'beacon', label: 'Beacon' },
  { key: 'compass', label: 'Compass' },
  { key: 'oak', label: 'Oak' },
  { key: 'wave', label: 'Wave' },
] as const
export type ClassEmblemKey = (typeof classEmblems)[number]['key']

// Keep the default pool stable even if the picker gains more choices.
const defaults = ['summit', 'orbit', 'beacon', 'compass', 'oak', 'wave'] as const satisfies readonly ClassEmblemKey[]

export function classEmblemFor(id: string, saved?: string | null): ClassEmblemKey {
  const selected = classEmblems.find(emblem => emblem.key === saved)
  if (selected) return selected.key
  let hash = 0
  for (let i = 0; i < id.length; i++) hash = (Math.imul(hash, 31) + id.charCodeAt(i)) >>> 0
  return defaults[hash % defaults.length]
}
