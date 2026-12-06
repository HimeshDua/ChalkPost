export const testSubjects = ['Math', 'Physics', 'Chemistry', 'ISL/Ethic', 'PST']

export function matchingSubject(name: string) {
  const normalized = name.trim().toLowerCase()
  if (normalized === 'maths' || normalized === 'mathematics') return 'Math'
  return testSubjects.find(subject => subject.toLowerCase() === normalized)
}

// Keep the five choices stable even before a teacher uploads their first source.
export function librarySubjects(rows: { id: string; name: string; used_bytes?: number }[]) {
  return testSubjects.map(name => {
    const row = rows.find(item => item.name === name)
      ?? rows.find(item => matchingSubject(item.name) === name)
    return { key: name, name, id: row?.id, used_bytes: row?.used_bytes ?? 0 }
  })
}
