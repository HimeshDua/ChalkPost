import { z } from 'zod'
import { avatarKeySchema, displayNameSchema, passwordResetSchema } from '../accounts/validation.ts'
import { enrollmentDetailsSchema } from '../classes/enrollment-validation.ts'

export const teacherDetailsSchema = z.object({
  displayName: displayNameSchema,
  avatarKey: avatarKeySchema.optional(),
  email: enrollmentDetailsSchema.shape.email,
  classIds: z.array(z.uuid({ error: 'Choose a valid class.' }))
    .min(1, 'Select at least one class.')
    .max(100, 'Select up to 100 classes.')
    .refine(ids => new Set(ids).size === ids.length, 'Select each class only once.'),
})
export const teacherSchema = z.intersection(teacherDetailsSchema, passwordResetSchema)
export const teacherClassesSchema = z.object({
  supportsTeacherAvatar: z.boolean().default(false),
  classes: z.array(z.object({ id: z.uuid(), name: z.string().min(1), avatar_key: z.string().nullable().optional() })),
})
