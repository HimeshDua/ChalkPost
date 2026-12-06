export const optionLabels = ['A', 'B', 'C', 'D'] as const

type QuestionFields = { kind: string; text: string; options: readonly string[] }

export function hasQuestionContent(question: QuestionFields) {
  return Boolean(question.text.trim() || (question.kind === 'mcq' && question.options.some(option => option.trim())))
}

export function isQuestionTypeLocked(question: QuestionFields) {
  return question.kind === 'mcq' && hasQuestionContent(question)
}

export function formatQuestion(text: string, options?: readonly string[]) {
  const prompt = text.trim()
  if (!options || !prompt) return prompt
  return [prompt, ...optionLabels.map((label, index) => `${label}. ${options[index].trim()}`)]
    .join('\n')
    .trimEnd()
}

export function readQuestion(text: string) {
  const lines = text.split(/\r?\n/)
  const choices = lines.slice(-optionLabels.length)
  const prompt = lines.slice(0, -optionLabels.length).join('\n')
  if (!prompt.trim() || !optionLabels.every((label, index) => {
    const line = choices[index]
    return line === label + '.' || line?.startsWith(label + '. ')
  })) return { text }

  return { text: prompt, options: choices.map(line => line.slice(2).trim()) }
}
