import type { Test } from '../../domain/classroom.ts'
import { matchingSubject } from '../../domain/subjects.ts'

export function savedQuestionBank(tests: Pick<Test, 'title' | 'subject' | 'questions'>[], subject: string, existing: string[]) {
  const normalize = (text: string) => text.trim().toLowerCase().replace(/\s+/g, ' ')
  const seen = new Set(existing.map(normalize))
  return tests.flatMap(test => {
    if ((matchingSubject(test.subject) ?? test.subject) !== subject) return []
    return test.questions.flatMap(question => {
      const key = normalize(question.text)
      if (!key || seen.has(key)) return []
      seen.add(key)
      return [{ text: question.text, title: test.title }]
    })
  })
}
