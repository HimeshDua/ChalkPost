import { testSubjects } from '../../domain/subjects.ts'
import { z } from 'zod'
import { formatQuestion } from './question-text.ts'

export const testLimits = {
  title: 160,
  question: 4000,
  questions: 100,
  minimum: 0.01,
  maximum: 10000,
} as const

export function optionalAttemptCount(requested: number | null, available: number) {
  return requested !== null && Number.isInteger(requested) && requested > 0 && requested < available
    ? requested
    : null
}

const visibleContent = /[\p{L}\p{N}\p{P}\p{S}]/u
const unsupportedControls = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u

export function singleLineText(label: string, maximum: number) {
  return z
    .string()
    .trim()
    .min(1, `Enter ${label}.`)
    .max(maximum, `Use ${maximum} characters or fewer.`)
    .refine(value => !value || visibleContent.test(value), `Enter readable text for ${label}.`)
    .refine(
      value => !unsupportedControls.test(value) && !/[\r\n\t]/u.test(value),
      'Use a single line without control characters.',
    )
}

function decimalSchema({
  label,
  minimum,
  maximum,
}: {
  label: string
  minimum: number
  maximum: number
}) {
  return z
    .string()
    .trim()
    .min(1, `Enter ${label.toLowerCase()}.`)
    .max(32, 'Use a shorter number without extra leading zeros.')
    .regex(/^-?(?:\d+\.?\d{0,2}|\.\d{1,2})$/, 'Use a number with up to two decimal places.')
    .transform(Number)
    .pipe(
      z
        .number()
        .min(minimum, `${label} must be at least ${minimum}.`)
        .max(maximum, `${label} cannot exceed ${maximum}.`),
    )
}

export const marksSchema = (maximum: number) => decimalSchema({ label: 'Marks', minimum: 0, maximum })

export function testEditorSchema({
  classIds,
  rosterIds,
  publish,
}: {
  classIds: string[]
  rosterIds: string[]
  publish: boolean
}) {
  return z
    .object({
      title: singleLineText('a test title', testLimits.title),
      subject: z.string().trim().refine(
        value => testSubjects.includes(value),
        'Select a subject.',
      ),
      class_id: z.string().refine(value => classIds.includes(value), 'Choose a class you teach.'),
      max_marks: decimalSchema({
        label: 'Total marks',
        minimum: testLimits.minimum,
        maximum: testLimits.maximum,
      }),
      questions: z
        .array(
          z.object({
            text: z
              .string()
              .trim()
              .max(testLimits.question, `Use ${testLimits.question} characters or fewer.`)
              .refine(
                value => !value || visibleContent.test(value),
                'Enter readable question text or remove this question.',
              )
              .refine(
                value => !unsupportedControls.test(value),
                'Remove unsupported control characters from this question.',
              ),
            options: z.array(z.string().trim()).length(4).optional(),
          }).superRefine(({ text, options }, context) => {
            if (!options) return
            const hasOptions = options.some(Boolean)
            if (!text && !hasOptions) return
            const issue = (message: string) => context.addIssue({ code: 'custom', path: ['text'], message })
            if (!text) issue('Enter the multiple-choice question.')
            else if (publish && options.some(option => !option)) issue('Fill in options A–D before assigning.')
            else if (options.some(option => /[\r\n]/u.test(option) || unsupportedControls.test(option))) {
              issue('Use one line of readable text for each option.')
            } else if (formatQuestion(text, options).length > testLimits.question) {
              issue(`Use ${testLimits.question} characters or fewer across the question and options.`)
            }
          }).transform(({ text, options }) => ({ text: formatQuestion(text, options) })),
        )
        .max(testLimits.questions, `A test can contain up to ${testLimits.questions} questions.`),
      audience: z.enum(['class', 'selected']),
      selected: z.array(z.string()),
    })
    .superRefine((input, context) => {
      if (input.audience === 'selected' && input.selected.some(id => !rosterIds.includes(id))) {
        context.addIssue({
          code: 'custom',
          path: ['selected'],
          message: 'Review the selection. Some students are no longer in this class.',
        })
      }
      if (!publish) return
      if (!input.questions.some(question => question.text)) {
        context.addIssue({
          code: 'custom',
          path: ['questions'],
          message: 'Add at least one question before assigning the test.',
        })
      }
      if (!rosterIds.length) {
        context.addIssue({
          code: 'custom',
          path: ['selected'],
          message: 'This class has no students. Save a draft until students are enrolled.',
        })
      } else if (
        input.audience === 'selected' &&
        !input.selected.length
      ) {
        context.addIssue({
          code: 'custom',
          path: ['selected'],
          message: 'Select at least one student from this class.',
        })
      }
    })
    .transform(input => ({
      draft: {
        title: input.title,
        subject: input.subject,
        class_id: input.class_id,
        max_marks: input.max_marks,
        questions: input.questions.filter(question => question.text),
      },
      recipients: input.audience === 'class' ? null : [...new Set(input.selected)].sort(),
    }))
}

export function marksValidator(maximum: number, report?: (message: string) => void) {
  let schema: ReturnType<typeof marksSchema> | undefined
  return (value: unknown) => {
    schema ??= marksSchema(maximum)
    const result = schema.safeParse(value)
    const message = result.success ? '' : (result.error.issues[0]?.message ?? 'Enter valid marks.')
    report?.(message)
    return { ...result, message }
  }
}
