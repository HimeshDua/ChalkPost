import { z } from 'zod'
import type { Backend } from '../../data/backend'
import { provider, type Provider } from './api.ts'

export async function readAnswerKey(
  client: Backend, testId: string, questions: string[], signal: AbortSignal,
): Promise<{ answers: string[]; provider: Provider } | null> {
  signal.throwIfAborted()
  const { data, error } = await client.rpc('read_teacher_answer_key', {
    p_test_id: testId, p_questions: questions,
  }).abortSignal(signal)
  if (error) throw error
  signal.throwIfAborted()
  const result = z.array(z.object({
    answers: z.array(z.string().min(1).max(4000)).min(1).max(questions.length),
    provider,
  })).max(1).safeParse(data)
  if (!result.success) throw new Error('Could not read the saved answer key. Try again.')
  return result.data[0] ?? null
}

export async function writeAnswerKey(
  client: Backend, testId: string, questions: string[], answers: string[],
  source: Provider, signal: AbortSignal, expectedAnswers: string[],
): Promise<void> {
  signal.throwIfAborted()
  const { error } = await client.rpc('write_teacher_answer_key', {
    p_test_id: testId, p_questions: questions, p_answers: answers, p_provider: source,
    p_expected_answers: expectedAnswers,
  }).abortSignal(signal)
  if (error) throw error
  signal.throwIfAborted()
}
