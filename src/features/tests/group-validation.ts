import { z } from 'zod'
import { marksSchema, singleLineText } from './validation.ts'

export function visibleGroupErrors(
  errors: Record<string, string | undefined>,
  touched: ReadonlySet<string>,
  attempted: boolean,
  questionIndices: number[],
) {
  return Object.fromEntries(Object.entries(errors).filter(([path]) => {
    if (attempted) return true
    const [field, index, detail] = path.split('.')
    const touchKey = field === 'answers' && detail === 'points'
      ? `points.${questionIndices[Number(index)]}`
      : field
    return touched.has(touchKey)
  }))
}

export function groupSchema(maximum: number, questions: number, eligible: Set<string>) {
  return z
    .object({
      kind: z.enum(['group', 'team']),
      label: singleLineText('a group or team name', 80),
      marks: marksSchema(maximum),
      members: z
        .array(z.string())
        .min(2, 'Choose at least two students.')
        .max(100, 'Choose no more than 100 students.')
        .refine(
          (ids) => new Set(ids).size === ids.length && ids.every((id) => eligible.has(id)),
          'The roster changed. Check your selection.',
        ),
      answers: z.array(
        z.object({ question_index: z.number().int().min(0).lt(questions), student_id: z.string(), points: marksSchema(maximum) }),
      ),
    })
    .superRefine(({ kind, marks, members, answers }, ctx) => {
      if (
        new Set(answers.map((a) => a.question_index)).size !== answers.length ||
        answers.some((a) => !members.includes(a.student_id))
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['answers'],
          message: 'Choose one selected student per answered question.',
        })
      }
      if (kind === 'group' && answers.length) {
        ctx.addIssue({ code: 'custom', path: ['answers'], message: 'Question points belong to team scoring.' })
      }
      if (kind === 'team' && Math.round(answers.reduce((sum, answer) => sum + answer.points, 0) * 100) / 100 !== marks) {
        ctx.addIssue({ code: 'custom', path: ['marks'], message: 'The team total must equal its question points.' })
      }
    })
}
