import type { Content, TDocumentDefinitions } from 'pdfmake/interfaces'
import { dateLabel, type Test } from '../../domain/classroom.ts'
import { optionLabels, readQuestion } from './question-text.ts'
import { csvDocument } from './result-report.ts'

function attemptInstructions(test: Test) {
  return test.attempt_count !== null && test.attempt_count < test.questions.length
    ? `Attempt any ${test.attempt_count} of the following ${test.questions.length} questions.`
    : 'Attempt all questions.'
}

export function questionCsv(test: Test): string {
  return csvDocument([
    ['Question paper', test.title],
    ['Subject', test.subject],
    ['Maximum marks', test.max_marks],
    ['Assigned date', test.published_at ? dateLabel(test.published_at) : ''],
    ['Name', ''],
    ['Class', ''],
    ['Instructions', attemptInstructions(test)],
    [],
    ['Question', 'Prompt', ...optionLabels.map(label => 'Choice ' + label)],
    ...test.questions.map((question, index) => {
      const { text, options } = readQuestion(question.text)
      return [index + 1, text, ...optionLabels.map((_, choice) => options?.[choice] ?? '')]
    }),
  ])
}

export function questionDocument(test: Test): TDocumentDefinitions {
  const questions: Content[] = test.questions.map((question, index) => {
    const { text, options } = readQuestion(question.text)
    return {
      stack: [
        { text: `Q${index + 1}. ${text}`, bold: true },
        ...(options ?? []).map((option, choice) => ({
          text: `${optionLabels[choice]}. ${option}`,
          margin: [18, 5, 0, 0] satisfies [number, number, number, number],
        })),
      ],
      margin: [0, 0, 0, 18],
    }
  })

  return {
    info: { title: test.title + ' question paper', creator: 'ChalkPost' },
    pageSize: 'A4',
    pageMargins: [42, 42, 42, 42],
    defaultStyle: { fontSize: 11, lineHeight: 1.25, color: '#222222' },
    content: [
      { text: 'ChalkPost | Question paper', fontSize: 10, color: '#555555', margin: [0, 0, 0, 8] },
      { text: test.title, fontSize: 22, bold: true, margin: [0, 0, 0, 10] },
      { text: test.subject + ' | ' + test.max_marks + ' total marks', margin: [0, 0, 0, 5] },
      ...(test.published_at ? [{ text: 'Assigned ' + dateLabel(test.published_at), margin: [0, 0, 0, 5] satisfies [number, number, number, number] }] : []),
      { text: 'Name: ______________________________    Class: __________________', margin: [0, 16, 0, 16] },
      { text: attemptInstructions(test), margin: [0, 0, 0, 18] },
      ...questions,
    ],
    footer: (page, total) => ({ text: page + ' / ' + total, alignment: 'right', fontSize: 9, margin: [0, 10, 42, 0] }),
  }
}
