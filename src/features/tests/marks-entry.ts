// The editing grammar allows an unfinished decimal. Submission still uses marksValidator.
export function normalizeMarksEdit(value: string): string | null {
  const normalized = value.replace(',', '.')
  return !/[\r\n]/.test(value) && /^\d*(?:\.\d{0,2})?$/.test(normalized) ? normalized : null
}

export const marksEntryHint = 'Use digits and up to two decimal places.'
