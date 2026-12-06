export type BatchDraft = { id: string; revision: number }

export type BatchAssignmentTarget = { classId: string; savedDraft?: BatchDraft }

type BatchPosition = { classId: string; index: number; total: number }
export type BatchAssignmentCompleted = BatchPosition & {
  kind: 'saved' | 'published'
  draft: BatchDraft
}
export type BatchAssignmentFailure = BatchPosition & { recovery: 'tests'; error: unknown } & (
  | { kind: 'failed'; stage: 'save' }
  | { kind: 'failed'; stage: 'publish'; draft: BatchDraft }
)
export type BatchAssignmentProgress =
  | (BatchPosition & { kind: 'saving' })
  | (BatchPosition & { kind: 'publishing'; draft: BatchDraft })
  | BatchAssignmentCompleted
  | BatchAssignmentFailure

export type BatchAssignmentResult = {
  completed: BatchAssignmentCompleted[]
  remainingClassIds: string[]
} & (
  | { kind: 'complete' }
  | { kind: 'stopped'; failure: BatchAssignmentFailure }
)

export type BatchAssignmentOptions = {
  targets: readonly BatchAssignmentTarget[]
  mode: 'draft' | 'publish'
  saveDraft: (classId: string) => Promise<BatchDraft>
  publishTest: (classId: string, draft: BatchDraft) => Promise<void>
  onProgress?: (progress: BatchAssignmentProgress) => void
}

// A rejected write can have committed before the response was lost. Recovery
// must inspect Tests; rerunning the original selection could create duplicates.
export async function runBatchAssignment({
  targets, mode, saveDraft, publishTest, onProgress,
}: BatchAssignmentOptions): Promise<BatchAssignmentResult> {
  const byClass = new Map<string, BatchAssignmentTarget>()
  for (const target of targets) {
    if (!byClass.has(target.classId) || target.savedDraft) byClass.set(target.classId, target)
  }
  const unique = [...byClass.values()]
  const completed: BatchAssignmentCompleted[] = []

  for (const [index, target] of unique.entries()) {
    const position = { classId: target.classId, index, total: unique.length }
    let draft = target.savedDraft

    if (!draft) {
      onProgress?.({ ...position, kind: 'saving' })
      try {
        draft = await saveDraft(target.classId)
      } catch (error) {
        const failure: BatchAssignmentFailure = { ...position, kind: 'failed', stage: 'save', recovery: 'tests', error }
        onProgress?.(failure)
        return { kind: 'stopped', completed, failure, remainingClassIds: unique.slice(index + 1).map(item => item.classId) }
      }
    }

    if (mode === 'publish') {
      onProgress?.({ ...position, kind: 'publishing', draft })
      try {
        await publishTest(target.classId, draft)
      } catch (error) {
        const failure: BatchAssignmentFailure = { ...position, kind: 'failed', stage: 'publish', draft, recovery: 'tests', error }
        onProgress?.(failure)
        return { kind: 'stopped', completed, failure, remainingClassIds: unique.slice(index + 1).map(item => item.classId) }
      }
    }

    const result: BatchAssignmentCompleted = { ...position, kind: mode === 'publish' ? 'published' : 'saved', draft }
    completed.push(result)
    onProgress?.(result)
  }

  return { kind: 'complete', completed, remainingClassIds: [] }
}
