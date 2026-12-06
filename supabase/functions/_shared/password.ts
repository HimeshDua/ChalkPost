export const passwordMin = 12
export const passwordBytes = 72

export function passwordProblem(value: string) {
  if (!value.trim()) return 'Enter a new password.'
  if (new TextEncoder().encode(value).length > passwordBytes)
    return 'Use at most 72 bytes. Emoji and accented letters can take several bytes.'
  if (Array.from(value.trim()).length < passwordMin)
    return 'Use at least 12 characters, excluding outer spaces.'
  if (/\p{Cc}/u.test(value))
    return 'Remove tabs, line breaks and control characters.'
  const compact = value.toLowerCase().replaceAll('@', 'a').replace(/[^\p{L}\p{N}]/gu, '')
  if (
    /^(?:password|passw0rd|qwerty|letmein|welcome|chalkpost|admin|iloveyou|student|teacher)\d*$/u.test(
      compact,
    ) ||
    /^(.{1,36})\1+$/u.test(compact) ||
    /^(?:1234567890|0987654321|abcdefghijkl|qwertyuiop)/.test(
      compact,
    ) ||
    new Set(value.trim()).size < 5
  )
    return 'Avoid common words, sequences and repeated patterns. Try unrelated words.'
  return ''
}

export function passwordStrength(value: string) {
  if (!value) return 0
  if (passwordProblem(value)) return 1
  const length = Array.from(value.trim()).length
  return length >= 20 && new Set(value.toLowerCase()).size >= 10 ? 3 : 2
}

