import { Popover } from '@base-ui/react/popover'
import { LockSimpleIcon } from '@phosphor-icons/react/dist/csr/LockSimple'
import { ArrowDownIcon } from '@phosphor-icons/react/dist/csr/ArrowDown'
import { SubjectIcon } from '../../components/subject-icon'
import { StudentProfileLink } from './student-profile-link'
import { Dot } from '../../components/dot'
import { MarksInput } from './marks-input'
import { Search as RosterSearchIcon } from '../../components/icons'
import { matchingSubject, testSubjects } from '../../domain/subjects'
import { useUnsavedChanges } from '../../hooks/use-unsaved-changes'
import { useWorkspaceToast } from '../../components/workspace-notifications'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Alert, AlertTitle, AlertDescription } from '../../components/ui/alert'
import { Button } from '../../components/ui/button'
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  CardFooter,
} from '../../components/ui/card'
import {
  Field,
  FieldGroup,
  FieldLabel,
  FieldDescription,
  FieldError,
  FieldSet,
  FieldLegend,
} from '../../components/ui/field'
import { Textarea } from '../../components/ui/textarea'
import { RadioGroup, RadioGroupItem } from '../../components/ui/radio-group'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '../../components/ui/dialog'
import { Input } from '../../components/ui/input'
import type { Backend } from '../../data/backend'
import type { ClassroomData, Test } from '../../domain/classroom'
import { collectFieldErrors, type FieldErrors } from '../../lib/field-errors'
import { teacherTestPath } from './test-link'
import { GenerateQuestions } from '../ai/generate-questions'
import { kinds } from '../ai/generation'
import { clearRecovery, editorRecoverySchema, localRecoveryStorage, readRecovery, recoveryKey, writeRecovery } from './editor-recovery'
import { MobileDraftAction } from './mobile-draft-action'
import { BatchPicker } from './batch-picker'
import { runBatchAssignment } from './batch-assignment'
import { QuestionBank } from './question-bank'
import { Chip } from '../../components/ui/chip'
import { formatQuestion, hasQuestionContent, isQuestionTypeLocked, optionLabels, readQuestion } from './question-text'
import { optionalAttemptCount, testEditorSchema, testLimits } from './validation'
import './teacher.css'
import { feedbackForAction } from '../../lib/haptics'
import { saveDraft, publishTest, errorMessage } from '../../data/backend'
import { ArrowRight, Plus, Trash2 } from '../../components/icons'
import {
  CheckOption,
  Notice,
  PageHeader,
  SelectField,
} from '../../components/classroom'
type SaveProps = {
  client: Backend
  data: ClassroomData
  refresh: () => Promise<boolean>
  userId: string
}
type QuestionKind = keyof typeof kinds
type EditorQuestion = { id: number; text: string; kind: QuestionKind; options: string[] }
const questionTypes = Object.entries(kinds).map(([id, name]) => ({ id, name }))

function editorQuestion(id: number, savedText = ''): EditorQuestion {
  const { text, options } = readQuestion(savedText)
  return { id, text, kind: options ? 'mcq' : 'short', options: options ?? optionLabels.map(() => '') }
}

function SubjectLockHint({ reason }: { reason: string }) {
  const [open, setOpen] = useState(false)
  return <Popover.Root open={open} onOpenChange={setOpen}>
    <Popover.Trigger type="button" aria-label="Why is Subject locked?" openOnHover delay={150}
      onFocus={event => { if (event.currentTarget.matches(':focus-visible')) setOpen(true) }}
      className="inline-grid size-6 place-items-center rounded-sm text-muted-foreground hover:bg-muted focus-visible:outline-2">
      <LockSimpleIcon size={14} aria-hidden />
    </Popover.Trigger>
    <Popover.Portal>
      <Popover.Positioner side="top" sideOffset={4} collisionPadding={12} className="z-50">
        <Popover.Popup initialFocus={false} finalFocus={false}
          className="max-w-60 rounded-md border bg-popover px-3 py-2 text-sm text-popover-foreground shadow-md">
          <Popover.Title className="sr-only">Subject locked</Popover.Title>
          <Popover.Description>{reason}</Popover.Description>
        </Popover.Popup>
      </Popover.Positioner>
    </Popover.Portal>
  </Popover.Root>
}

export function TestEditor({
  client,
  data,
  refresh,
  test,
  copyFrom,
  userId,
  offline = false,
}: SaveProps & { test?: Test; copyFrom?: Test; offline?: boolean }) {
  const toast = useWorkspaceToast()
  const offlineRef = useRef(offline)
  offlineRef.current = offline
  const reconnectMessage = 'Reconnect to save this draft or assign the test. Your edits stay on this device.'
  const source = test ?? copyFrom
  const localKey = recoveryKey(userId, test?.id ?? (copyFrom ? `copy-${copyFrom.id}` : 'new'))
  const [recovery, setRecovery] = useState(() => readRecovery(localRecoveryStorage, localKey, editorRecoverySchema))
  const [storageFailed, setStorageFailed] = useState(false)
  const [hasSuggestions, setHasSuggestions] = useState(false)
  const savedSuccessfully = useRef(false)
  // Keep the version that supplied the form, even when the workspace refreshes.
  const [saved, setSaved] = useState(() => ({
    id: test?.id ?? null,
    revision: test?.revision ?? null,
    expectedRecipients: test?.draft_student_ids ?? null,
  }))
  const { id } = saved
  const [conflictDetected, setConflictDetected] = useState(false)
  const copyOnly = conflictDetected || Boolean(test?.published_at) || Boolean(id && saved.revision === null)
  const [title, setTitle] = useState(copyFrom ? `${copyFrom.title.slice(0, testLimits.title - 7)} (copy)` : test?.title ?? '')
  const [subject, setSubject] = useState(matchingSubject(source?.subject ?? '') ?? '')
  const [batchIds, setBatchIds] = useState<string[]>(() => {
    const first = source?.class_id ?? data.classes[0]?.id
    return first ? [first] : []
  })
  const classId = batchIds[0] ?? ''
  const multiple = batchIds.length > 1
  const [batchNotice, setBatchNotice] = useState('')
  const batchRunning = useRef(false)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])
  const [maximum, setMaximum] = useState(source?.max_marks.toString() ?? '')
  const [questions, setQuestions] = useState<EditorQuestion[]>(
    source?.questions.length
      ? source.questions.map((question, index) => editorQuestion(index, question.text))
      : [editorQuestion(0)],
  )
  const [requestedCount, setRequestedCount] = useState<number | null>(source?.attempt_count ?? null)
  const [initial] = useState(() => ({ requestedCount, title, subject, classId, maximum, questions, recipients: test?.draft_student_ids ?? null }))
  const [nextQuestion, setNextQuestion] = useState(questions.length)
  const [audience, setAudience] = useState<'class' | 'selected'>(initial.recipients === null ? 'class' : 'selected')
  const [selected, setSelected] = useState<string[]>(initial.recipients ?? [])
  useEffect(() => {
    if (recovery || savedSuccessfully.current || batchRunning.current || batchNotice) return
    const changed = title !== initial.title || subject !== initial.subject || classId !== initial.classId || multiple || maximum !== initial.maximum || requestedCount !== initial.requestedCount || audience !== (initial.recipients === null ? 'class' : 'selected') || JSON.stringify(selected) !== JSON.stringify(initial.recipients ?? []) || JSON.stringify(questions) !== JSON.stringify(initial.questions)
    if (!changed && !attemptedPublish.current) { clearRecovery(localRecoveryStorage, localKey); return }
    setStorageFailed(!writeRecovery(localRecoveryStorage, localKey, { ...saved, title, subject, classId, batchIds, maximum, questions, requestedCount, audience, selected }))
  }, [saved, title, subject, classId, maximum, questions, requestedCount, audience, selected, initial, localKey, recovery, batchIds, multiple, batchNotice])
  function restoreRecovery(afterBatchReview = false) {
    if (!recovery) return
    setSaved({ id: recovery.id, revision: recovery.revision, expectedRecipients: recovery.expectedRecipients })
    setTitle(recovery.title)
    setSubject(recovery.subject)
    setBatchIds(recovery.batchIds ?? (recovery.classId ? [recovery.classId] : []))
    setBatchNotice(afterBatchReview ? '' : recovery.batchNotice ?? '')
    setMaximum(recovery.maximum)
    setQuestions(recovery.questions)
    setNextQuestion(Math.max(...recovery.questions.map(question => question.id)) + 1)
    setRequestedCount(recovery.requestedCount)
    setAudience(recovery.audience)
    setSelected(recovery.selected)
    setRecovery(null)
  }
  const audienceChanged = audience === 'class'
    ? initial.recipients !== null
    : initial.recipients === null || selected.length !== initial.recipients.length ||
      initial.recipients.some(id => !selected.includes(id))
  useUnsavedChanges(
    title !== initial.title || subject !== initial.subject || classId !== initial.classId || multiple ||
    maximum !== initial.maximum || requestedCount !== initial.requestedCount || audienceChanged ||
    questions.length !== initial.questions.length ||
    questions.some((q, i) => {
      const original = initial.questions[i]
      return !original || q.text !== original.text || q.kind !== original.kind ||
        q.options.some((option, index) => option !== original.options[index])
    }),
  )
  const [busy, setBusy] = useState(false)
  const [saveAction, setSaveAction] = useState<'draft' | 'publish' | null>(null)
  const [error, setError] = useState('')
  const [validationMode, setValidationMode] = useState<
    'draft' | 'publish' | null
  >(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [touched, setTouched] = useState<string[]>([])
  useEffect(() => {
    if (offline) setConfirmOpen(false)
    else setError(current => current === reconnectMessage ? '' : current)
  }, [offline])
  function touch(field: string) {
    setTouched(current => current.includes(field) ? current : [...current, field])
    setError('')
  }
  function updateQuestion(id: number, changes: Partial<Omit<EditorQuestion, 'id'>>) {
    touch(`question-${id}`)
    setQuestions(current => current.map(question => {
      if (question.id !== id || (changes.kind && isQuestionTypeLocked(question))) return question
      return { ...question, ...changes }
    }))
  }

  const attemptedPublish = useRef<{ id: string; revision: number; request: string } | null>(null)
  const roster = data.memberships.filter(
    (member) => member.class_id === classId && member.role === 'student',
  )
  const [studentSearch, setStudentSearch] = useState('')
  const largeRoster = roster.length >= 8
  const query = largeRoster ? studentSearch.trim().toLowerCase() : ''
  const matches = query
    ? roster.filter(member => member.display_name.toLowerCase().includes(query))
    : roster
  const matchingIds = new Set(matches.map(member => member.user_id))
  const checkedMatches = selected.filter(id => matchingIds.has(id)).length
  function selectMatches(check: boolean) {
    if (offlineRef.current) return
    touch('selected')
    setSelected(current => check
      ? Array.from(new Set([...current, ...matchingIds]))
      : current.filter(id => !matchingIds.has(id)))
  }

  const selectedRecipients = roster
    .filter((member) => selected.includes(member.user_id))
    .map((member) => member.user_id)
  const selectedClass = data.classes.find((group) => group.id === classId)
  const selectedBatches = data.classes.filter(group => batchIds.includes(group.id))
  const missingBatch = selectedBatches.length !== batchIds.length
  const batchSizes = new Map<string, number>()
  for (const member of data.memberships) {
    if (member.role === 'student') batchSizes.set(member.class_id, (batchSizes.get(member.class_id) ?? 0) + 1)
  }
  const emptyBatches = selectedBatches.filter(group => !batchSizes.get(group.id))
  const titleNearLimit = title.length >= testLimits.title * 0.8
  const recipientCount =
    multiple ? selectedBatches.reduce((total, group) => total + (batchSizes.get(group.id) ?? 0), 0)
      : audience === 'class' ? roster.length : selectedRecipients.length
  const unavailable = audience === 'selected' && selected.length !== selectedRecipients.length
  const canAssign =
    !unavailable && !missingBatch && !emptyBatches.length &&
    classId !== '' &&
    recipientCount > 0 &&
    questions.some((question) => question.text.trim())
  const questionCount = questions.filter((question) =>
    question.text.trim(),
  ).length
  const hasQuestionText = questions.some(hasQuestionContent)
  const subjectLocked = Boolean(subject) && (hasQuestionText || hasSuggestions)
  const lockedBy = hasQuestionText && hasSuggestions ? 'questions and AI suggestions' : hasSuggestions ? 'AI suggestions' : 'questions'
  const existingQuestions = questions.map(q => formatQuestion(q.text, q.kind === 'mcq' ? q.options : undefined)).filter(Boolean)
  function addQuestions(items: string[]) {
    const additions = items.slice(0, testLimits.questions - questions.filter(hasQuestionContent).length).map((text, index) => editorQuestion(nextQuestion + index, text))
    setQuestions(current => [...current.filter(hasQuestionContent), ...additions])
    setNextQuestion(nextQuestion + additions.length)
    requestAnimationFrame(() => document.getElementById('question-' + nextQuestion)?.focus())
  }

  const attemptCount = optionalAttemptCount(requestedCount, questionCount)

  function parseEditor(publish: boolean) {
    return testEditorSchema({
      classIds: data.classes.map((group) => group.id),
      rosterIds: roster.map((member) => member.user_id),
      publish,
    }).safeParse({
      title,
      subject,
      class_id: classId,
      max_marks: maximum,
      questions: questions.map(({ text, kind, options }) => ({
        text,
        options: kind === 'mcq' ? options : undefined,
      })),
      audience,
      selected,
    })
  }

  const current = parseEditor(validationMode === 'publish')
  const fields: FieldErrors =
    current.success ? {} : Object.fromEntries(
      Object.entries(collectFieldErrors(current.error)).filter(([key]) => {
        const questionIndex = key.startsWith('questions.') ? Number(key.split('.')[1]) : null
        const field = questionIndex === null ? key : `question-${questions[questionIndex]?.id}`
        return validationMode !== null || touched.includes(field)
      }),
    )

  function validate(publish: boolean) {
    const parsed = parseEditor(publish)
    setError('')
    setValidationMode(parsed.success ? null : publish ? 'publish' : 'draft')
    if (!parsed.success) {
      requestAnimationFrame(() =>
        document
          .querySelector<HTMLElement>('#test-editor [aria-invalid="true"]')
          ?.focus(),
      )
    }
    return parsed
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || recovery || batchRunning.current || batchNotice) return
    const feedback = feedbackForAction(event.currentTarget)
    if (!batchIds.length) { setError('Choose at least one batch.'); feedback('error'); return }
    if (offlineRef.current) {
      setConfirmOpen(false)
      setError(reconnectMessage)
      return
    }
    const editorRoute = window.location.hash
    const publish =
      event.nativeEvent instanceof SubmitEvent &&
      event.nativeEvent.submitter instanceof HTMLButtonElement &&
      event.nativeEvent.submitter.value === 'publish'
    setConfirmOpen(false)
    if (copyOnly && publish) return
    if (missingBatch || (publish && multiple && emptyBatches.length)) {
      feedback('error')
      setError('Review the selected batches before continuing.')
      return
    }
    const parsed = validate(publish)
    if (!parsed.success) { feedback('error'); return }
    setBusy(true)
    setSaveAction(publish ? 'publish' : 'draft')
    const notification = toast.loading(publish ? 'Assigning test…' : 'Saving draft…')
    setError('')
    function reportSaved(message: string) {
      toast.success(message, { id: notification })
      feedback('success')
    }
    try {
      const { recipients } = parsed.data
      const draft = { ...parsed.data.draft, attempt_count: attemptCount }
      if (multiple) {
        if (id || audience !== 'class') throw new Error('Choose a single batch for this assignment.')
        const action = publish ? 'assigned' : 'saved'
        const recoveryData = { ...saved, title, subject, classId, batchIds, maximum, questions, requestedCount, audience, selected }
        const interrupted = 'A batch operation was interrupted. Check Tests before creating more copies.'
        if (!writeRecovery(localRecoveryStorage, localKey, { ...recoveryData, batchIds: [], classId: '', batchNotice: interrupted })) {
          throw new Error('Device recovery is unavailable. Save one batch at a time to avoid duplicate copies.')
        }
        batchRunning.current = true
        setBatchNotice(interrupted)
        const checkConnection = () => {
          if (!mounted.current || offlineRef.current || window.location.hash !== editorRoute) throw new Error('Batch operation interrupted.')
        }
        const result = await runBatchAssignment({
          targets: batchIds.map(classId => ({ classId })),
          mode: publish ? 'publish' : 'draft',
          saveDraft: target => {
            checkConnection()
            return saveDraft(client, null, { ...draft, class_id: target }, null, null, null)
          },
          publishTest: (target, savedDraft) => {
            checkConnection()
            return publishTest(client, savedDraft.id, null, { ...draft, class_id: target }, savedDraft.revision)
          },
        })
        if (!mounted.current) return
        if (result.kind === 'stopped') {
          feedback('error')
          const nameOf = (target: string) => selectedBatches.find(group => group.id === target)?.name ?? target
          const completed = result.completed.map(item => nameOf(item.classId)).join(', ')
          const remaining = result.remainingClassIds.map(nameOf).join(', ')
          const message = [completed && ('Already ' + action + ': ' + completed + '.'),
            'Check ' + nameOf(result.failure.classId) + ' in Tests before retrying.',
            remaining && ('Not started: ' + remaining + '.')].filter(Boolean).join(' ')
          setBatchNotice(message)
          setBatchIds(result.remainingClassIds)
          writeRecovery(localRecoveryStorage, localKey, { ...recoveryData, batchIds: result.remainingClassIds, classId: result.remainingClassIds[0] ?? '', batchNotice: message })
          toast.dismiss(notification)
          if (!offlineRef.current) await refresh().catch(() => false)
          return
        }
        savedSuccessfully.current = true
        clearRecovery(localRecoveryStorage, localKey)
        clearRecovery(localRecoveryStorage, localKey + ':generation')
        reportSaved(publish ? 'Test assigned to ' + batchIds.length + ' batches.' : batchIds.length + ' drafts saved.')
        if (!offlineRef.current) await refresh().catch(() => false)
        if (mounted.current && window.location.hash === editorRoute) window.location.hash = '/tests'
        return
      }
      const request = JSON.stringify({ draft, recipients })
      const previous = attemptedPublish.current
      const { id: savedId, revision } =
        publish && previous?.request === request
          ? previous
          : copyOnly
            ? await saveDraft(client, null, draft, recipients, null, null)
            : await saveDraft(client, id, draft, recipients, saved.expectedRecipients, saved.revision)
      const snapshot = { id: savedId, revision, expectedRecipients: recipients }
      setSaved(snapshot)
      if (publish && offlineRef.current) {
        const message = 'Draft saved. Reconnect to assign this test.'
        setError(message)
        feedback('error')
        toast.error(message, { id: notification })
        return
      }
      if (publish) {
        setStorageFailed(!writeRecovery(localRecoveryStorage, localKey, { ...snapshot, title, subject, classId, maximum, questions, requestedCount, audience, selected }))
        attemptedPublish.current = { id: savedId, revision, request }
        await publishTest(client, savedId, recipients, draft, revision)
      }
      savedSuccessfully.current = true
      clearRecovery(localRecoveryStorage, localKey)
      clearRecovery(localRecoveryStorage, localKey + ':generation')
      reportSaved(publish ? 'Test assigned.' : 'Draft saved.')
      const refreshed = !offlineRef.current && await refresh().catch(() => false)
      if (mounted.current && window.location.hash === editorRoute) {
        window.location.hash =
          publish && refreshed ? teacherTestPath(savedId, true) : '/tests'
      }
    } catch (cause) {
      feedback('error')
      const conflict = typeof cause === 'object' && cause !== null && 'code' in cause && cause.code === '40001'
      if (conflict) setConflictDetected(true)
      // A different teacher may have published while this form was open.
      if (id && !copyOnly && !offlineRef.current) void refresh()
      toast.error(conflict ? 'This draft changed. Review the latest version.' : publish ? 'Test wasn’t assigned. Check the form and try again.' : 'Draft wasn’t saved. Try again.', { id: notification })
      setError(conflict
        ? 'A newer version exists. Save your edits as a separate draft.'
        : errorMessage(cause))
    } finally {
      batchRunning.current = false
      setBusy(false)
      setSaveAction(null)
    }
  }

  const draftLabel = saveAction === 'draft' ? 'Saving draft…' : copyOnly ? 'Save as new draft' : multiple ? 'Save drafts' : 'Save draft'
  const draftDisabled = busy || offline || !classId || missingBatch
  return (
    <div className="tc-page tc-editor-page" data-create-test={test ? undefined : ''}>
      <PageHeader
        title={test ? 'Edit draft' : 'New test'}
        action={
          <Button type="button" variant="ghost" className="tc-assignment-jump"
            onClick={() => {
              const heading = document.getElementById('assignment-heading')
              heading?.focus({ preventScroll: true })
              heading?.scrollIntoView({ block: 'start' })
            }}>
            Assignment <ArrowDownIcon aria-hidden />
          </Button>
        }
      />
      {offline && <Notice>
        <p>You’re editing offline. Changes are kept in this tab with a recovery copy on this device. Reconnect to save or assign this test.</p>
        <p className="mt-1">The class roster is a read-only snapshot. AI generation and the question bank need a connection.</p>
      </Notice>}
      {copyOnly && <Notice>The original can no longer be edited from this version. Save a copy to keep your changes.</Notice>}
      {recovery?.batchNotice && <Notice><p>{recovery.batchNotice}</p>
        <div className="mt-3 flex flex-wrap items-center gap-3"><a className="underline" href="#/tests">Open Tests</a>
          <Button variant="outline" type="button" onClick={() => restoreRecovery(true)}>I checked Tests · Continue editing</Button></div>
      </Notice>}
      {recovery && !recovery.batchNotice && <Notice>
        <p>Unsaved edits were found on this device. Restore them or continue with the saved version. Review restored content before saving.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button type="button" onClick={() => restoreRecovery()}>Restore edits</Button>
          <Button type="button" variant="outline" onClick={() => { clearRecovery(localRecoveryStorage, localKey); clearRecovery(localRecoveryStorage, localKey + ':generation'); setRecovery(null) }}>Discard local edits</Button>
        </div>
      </Notice>}
      {batchNotice && !busy && <Notice error><p>{batchNotice}</p><div className="mt-3 flex flex-wrap items-center gap-3">
        <a className="underline" href="#/tests">Open Tests</a>
        <Button type="button" variant="outline" onClick={() => setBatchNotice('')}>I checked Tests · Continue editing</Button>
      </div></Notice>}
      {storageFailed && <Notice error>{offline
        ? 'Device recovery is unavailable. Keep this tab open and copy your questions somewhere safe until you reconnect.'
        : 'Device recovery is unavailable. Save your draft before leaving this page.'}</Notice>}
      <form id="test-editor" onSubmit={save} noValidate aria-busy={busy}>
        <fieldset className="tc-editor" disabled={busy || Boolean(recovery) || Boolean(batchNotice)}>
          <div className="tc-editor-main">
            <Card
              className="tc-panel"
              role="region"
              aria-labelledby="test-details-heading"
            >
              <CardHeader className="tc-panel-heading">
                <CardTitle role="heading" aria-level={2} id="test-details-heading">Test details</CardTitle>
              </CardHeader>
              <CardContent className="tc-panel-body tc-details-container">
                <FieldGroup className="tc-editor-details">
                  <Field data-invalid={Boolean(fields.title)}>
                    <FieldLabel htmlFor="test-title">Title</FieldLabel>
                    <Input
                      id="test-title"
                      aria-invalid={Boolean(fields.title)}
                      aria-describedby={
                        [
                          titleNearLimit && 'test-title-hint',
                          fields.title && 'test-title-error',
                        ]
                          .filter(Boolean)
                          .join(' ') || undefined
                      }
                      value={title}
                      onChange={(event) => { touch('title'); setTitle(event.target.value) }}
                      placeholder="e.g. Chapter 3 · Electricity"
                      required
                      maxLength={testLimits.title}
                    />
                    {titleNearLimit && (
                      <FieldDescription
                        id="test-title-hint"
                        className="tc-character-count"
                      >
                        {testLimits.title - title.length} characters remaining
                      </FieldDescription>
                    )}
                    {fields.title && (
                      <FieldError id="test-title-error">
                        {fields.title}
                      </FieldError>
                    )}
                  </Field>
                  <FieldGroup className="tc-editor-details-row">
                    <SelectField
                      label="Subject"
                      options={testSubjects.map(name => ({ id: name, name, icon: <SubjectIcon subject={name} /> }))}
                      value={subject}
                      error={fields.subject}
                      labelAction={subjectLocked && <SubjectLockHint reason={`Clear ${lockedBy} to change the subject.`} />}
                      isDisabled={busy || subjectLocked}
                      onChange={value => { if (!subjectLocked) { touch('subject'); setSubject(value) } }}
                    />
                    <Field data-invalid={Boolean(fields.max_marks)}>
                      <FieldLabel htmlFor="test-maximum">
                        Total marks
                      </FieldLabel>
                      <MarksInput
                        id="test-maximum"
                        aria-invalid={Boolean(fields.max_marks)}
                        aria-describedby={fields.max_marks ? 'test-maximum-error' : undefined}
                        type="text"
                        maxLength={32}
                        value={maximum}
                        onChange={(event) => { touch('max_marks'); setMaximum(event.target.value) }}
                        placeholder="20"
                        required
                      />
                      {fields.max_marks && (
                        <FieldError id="test-maximum-error">
                          {fields.max_marks}
                        </FieldError>
                      )}
                    </Field>
                  </FieldGroup>
                </FieldGroup>
              </CardContent>
            </Card>
            <Card
              className="tc-panel"
              role="region"
              aria-labelledby="questions-heading"
            >
              <CardHeader className="tc-panel-heading">
                <CardTitle role="heading" aria-level={2} id="questions-heading">
                  Questions
                </CardTitle>
                {!recovery && !offline && <GenerateQuestions
                  key={subject}
                  client={client}
                  subject={subject}
                  existing={existingQuestions}
                  disabled={busy || !subject || Boolean(recovery)}
                  recoveryKey={localKey + ':generation'}
                  onPendingChange={setHasSuggestions}
                  onAdd={(_name, items) => addQuestions(items)}
                />}
              </CardHeader>
              <CardContent className="tc-question-editors">
                {questionCount > 1 && (
                  <SelectField
                    label={attemptCount == null ? `All ${questionCount} questions required` : 'Students must attempt'}
                    className="tc-attempt-setting"
                    value={String(attemptCount ?? 'all')}
                    options={[
                      { id: 'all', name: 'All ' + questionCount + ' questions', triggerLabel: 'Add choice' },
                      ...Array.from({ length: questionCount - 1 }, (_, index) => {
                        const count = questionCount - index - 1
                        return { id: String(count), name: 'Any ' + count + ' of ' + questionCount }
                      }),
                    ]}
                    isDisabled={busy}
                    onChange={value => setRequestedCount(value === 'all' ? null : Number(value))}
                  />
                )}
                <FieldGroup>
                  {questions.map((question, index) => {
                    const length = formatQuestion(question.text, question.kind === 'mcq' ? question.options : undefined).length
                    return (
                      <Field
                        className="tc-question-editor"
                        role="group"
                        aria-labelledby={`question-heading-${question.id}`}
                        key={question.id}
                        data-invalid={Boolean(fields[`questions.${index}.text`])}
                      >
                        <div className="tc-question-heading">
                          <h3 id={`question-heading-${question.id}`} className="tc-question-title">
                            {question.kind === 'mcq' ? 'MCQ' : 'Question'} {index + 1}
                          </h3>
                          {isQuestionTypeLocked(question) ? (
                            <span title="Clear the question and all options to change its type.">
                              <Chip label="Multiple choice" />
                              <span className="sr-only">Type locked. Clear the question and all options to change it.</span>
                            </span>
                          ) : (
                            <SelectField
                              label={`Question ${index + 1} type`}
                              className="tc-question-type [&>[data-slot=field-label]]:sr-only"
                              options={questionTypes}
                              value={question.kind}
                              isDisabled={busy}
                              onChange={value => updateQuestion(question.id, { kind: value as QuestionKind })}
                            />
                          )}
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className={questions.length === 1 && !hasQuestionContent(question)
                              ? 'tc-remove-question invisible'
                              : 'tc-remove-question'}
                            aria-label={`Remove question ${index + 1}`}
                            title={`Remove question ${index + 1}`}
                            onClick={() => {
                              const next =
                                questions[index + 1] ?? questions[index - 1]
                              setQuestions((current) =>
                                current.filter((item) => item.id !== question.id),
                              )
                              requestAnimationFrame(() =>
                                document
                                  .getElementById(
                                    next ? `question-${next.id}` : 'add-question',
                                  )
                                  ?.focus(),
                              )
                            }}
                          >
                            <Trash2 />
                          </Button>
                        </div>
                        <div className="tc-question-body">
                          <Textarea
                            aria-label={`Question ${index + 1} prompt`}
                            aria-invalid={Boolean(
                              fields[`questions.${index}.text`],
                            )}
                            aria-describedby={
                              [
                                length >= testLimits.question * 0.8 &&
                                  `question-hint-${question.id}`,
                                fields[`questions.${index}.text`] &&
                                  `question-error-${question.id}`,
                              ]
                                .filter(Boolean)
                                .join(' ') || undefined
                            }
                            id={`question-${question.id}`}
                            rows={2}
                            maxLength={testLimits.question}
                            value={question.text}
                            placeholder="Enter the question"
                            onChange={event => updateQuestion(question.id, { text: event.target.value })}
                          />
                          {question.kind === 'mcq' && (
                            <div className="tc-question-options">
                              {optionLabels.map((label, optionIndex) => {
                                const inputId = `question-${question.id}-option-${label}`
                                return (
                                  <Field key={label} className="min-w-0 gap-1">
                                    <FieldLabel htmlFor={inputId}>Option {label}</FieldLabel>
                                    <Input
                                      id={inputId}
                                      value={question.options[optionIndex]}
                                      maxLength={testLimits.question}
                                      disabled={busy}
                                      onChange={event => {
                                        const options = question.options.map((option, index) =>
                                          index === optionIndex ? event.target.value : option,
                                        )
                                        updateQuestion(question.id, { options })
                                      }}
                                    />
                                  </Field>
                                )
                              })}
                            </div>
                          )}
                          {length >= testLimits.question * 0.8 && (
                            <FieldDescription
                              id={`question-hint-${question.id}`}
                              className="tc-character-count"
                            >
                              {Math.max(0, testLimits.question - length)}{' '}
                              characters remaining
                            </FieldDescription>
                          )}
                          {fields[`questions.${index}.text`] && (
                            <FieldError id={`question-error-${question.id}`}>
                              {fields[`questions.${index}.text`]}
                            </FieldError>
                          )}
                        </div>
                      </Field>
                    )
                  })}
                </FieldGroup>
              </CardContent>
              {fields.questions && <FieldError>{fields.questions}</FieldError>}
              <CardFooter className="tc-panel-footer tc-question-footer">
                {!offline && <QuestionBank client={client} tests={data.tests} subject={subject} existing={existingQuestions} remaining={testLimits.questions - questions.filter(hasQuestionContent).length} disabled={busy || Boolean(recovery) || Boolean(batchNotice)} onAdd={addQuestions} />}
                <Button
                  variant="outline"
                  id="add-question"
                  type="button"
                  disabled={questions.length >= testLimits.questions}
                  onClick={() => {
                    setQuestions([...questions, editorQuestion(nextQuestion)])
                    setNextQuestion(nextQuestion + 1)
                    requestAnimationFrame(() =>
                      document
                        .getElementById(`question-${nextQuestion}`)
                        ?.focus(),
                    )
                  }}
                >
                  <Plus data-icon="inline-start" />
                  Add question
                </Button>
                {questions.length >= testLimits.questions * 0.9 && (
                  <p className="tc-helper">{questions.length} of {testLimits.questions} question fields</p>
                )}
              </CardFooter>
            </Card>
          </div>
          <aside
            className="tc-editor-side"
            aria-labelledby="assignment-heading"
          >
            <Card className="tc-panel">
              <CardHeader className="tc-panel-heading">
                <CardTitle
                  role="heading"
                  aria-level={2}
                  id="assignment-heading"
                  tabIndex={-1}
                >
                  Assignment
                </CardTitle>
              </CardHeader>
              <CardContent className="tc-panel-body">
                <BatchPicker classes={data.classes} value={batchIds} disabled={busy || id !== null}
                  onChange={ids => {
                    touch('class_id')
                    setStudentSearch('')
                    setBatchIds(ids)
                    setSelected([])
                    setAudience('class')
                  }} />
                {fields.class_id && <FieldError>{fields.class_id}</FieldError>}
                {!multiple && (roster.length > 0 || audience === 'selected') && (
                  <FieldSet data-invalid={Boolean(fields.selected)}>
                    <FieldLegend variant="label">Assign to</FieldLegend>
                    <RadioGroup
                      value={audience}
                      disabled={offline}
                      onValueChange={(value) => {
                        if (offlineRef.current) return
                        touch('selected')
                        setStudentSearch('')
                        if (value === 'class' || value === 'selected')
                          setAudience(value)
                      }}
                      aria-describedby={
                        fields.selected ? 'test-recipients-error' : undefined
                      }
                    >
                      <Field orientation="horizontal">
                        <RadioGroupItem id="audience-class" value="class" />
                        <FieldLabel htmlFor="audience-class">
                          Whole class
                        </FieldLabel>
                      </Field>
                      <Field orientation="horizontal">
                        <RadioGroupItem
                          id="audience-selected"
                          value="selected"
                        />
                        <FieldLabel htmlFor="audience-selected">
                          Selected students
                        </FieldLabel>
                      </Field>
                    </RadioGroup>
                  </FieldSet>
                )}
                {audience === 'selected' && largeRoster && (
                  <div className="grid min-w-0 gap-1">
                    <div className="relative">
                      <RosterSearchIcon aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        id="student-search"
                        type="search"
                        aria-label="Search students"
                        placeholder="Search students"
                        className="ps-9"
                        value={studentSearch}
                        onChange={event => setStudentSearch(event.target.value)}
                        onKeyDown={event => {
                          if (event.key === 'Enter') event.preventDefault()
                        }}
                      />
                    </div>
                    {matches.length ? (
                      <div className="flex flex-wrap items-center justify-between gap-x-2">
                        <Button type="button" variant="link" size="sm" className="px-1"
                          disabled={offline || checkedMatches === matches.length} onClick={() => selectMatches(true)}>
                          {query ? `Select matches (${matches.length})` : 'Select all'}
                        </Button>
                        <Button type="button" variant="ghost" size="sm" className="px-1"
                          disabled={offline || !checkedMatches} onClick={() => selectMatches(false)}>
                          {query ? 'Clear matches' : 'Clear all'}
                        </Button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between text-sm">
                        <span role="status" className="flex items-center gap-2"><Dot pose="search" compact />No matching students</span>
                        <Button type="button" variant="link" size="sm" onClick={() => {
                          setStudentSearch('')
                          document.getElementById('student-search')?.focus()
                        }}>Clear search</Button>
                      </div>
                    )}
                  </div>
                )}
                {audience === 'selected' && matches.length > 0 && (
                  <div key={query} className={largeRoster ? 'tc-student-checklist tc-roster-results' : 'tc-student-checklist'} role="group" aria-labelledby="audience-selected"
                    aria-invalid={Boolean(fields.selected)}
                    aria-describedby={fields.selected ? 'test-recipients-error' : 'test-assignment-status'}>
                    {matches.map((member) => (
                      <div key={member.user_id} className="tc-student-choice">
                        <CheckOption
                          checked={selected.includes(member.user_id)}
                          isDisabled={busy || offline}
                          onChange={(checked) => {
                            if (offlineRef.current) return
                            touch('selected')
                            setSelected((current) =>
                              checked
                                ? [...current, member.user_id]
                                : current.filter(
                                    (student) => student !== member.user_id,
                                  ),
                            )
                          }}
                        >
                          {member.display_name}
                        </CheckOption>
                        {!offline && <StudentProfileLink studentId={member.user_id} name={member.display_name} />}
                      </div>
                    ))}
                  </div>
                )}
                {offline && audience === 'class' && roster.length > 0 && (
                  <ul className="tc-student-checklist" aria-label="Cached class roster">
                    {roster.map(member => <li key={member.user_id} className="text-sm">{member.display_name}</li>)}
                  </ul>
                )}
                {unavailable && (
                  <Alert>
                    <AlertTitle>The class roster changed</AlertTitle>
                    <AlertDescription>
                      Some selected students are no longer in this class. Remove them before saving or assigning.
                      <Button type="button" variant="outline" disabled={busy || offline} onClick={() => {
                        if (offlineRef.current) return
                        touch('selected')
                        setSelected(selectedRecipients)
                      }}>Remove unavailable students</Button>
                    </AlertDescription>
                  </Alert>
                )}
                {fields.selected && (
                  <FieldError id="test-recipients-error">
                    {fields.selected}
                  </FieldError>
                )}
                {missingBatch ? <Notice error>A selected batch is no longer available. Review your selection.</Notice>
                : multiple ? <p role="status" id="test-assignment-status" className="tc-assignment-status">
                  {emptyBatches.length
                    ? 'No students in ' + emptyBatches.map(group => group.name).join(', ') + '. Save drafts or deselect empty batches before assigning.'
                    : 'Whole batches · ' + recipientCount + ' student assignments. Each batch gets its own copy.'}
                </p> : !selectedClass ? (
                  <Alert role="status">
                    <AlertTitle>Choose a class</AlertTitle>
                    <AlertDescription>
                      Select a class before saving or assigning this test.
                    </AlertDescription>
                  </Alert>
                ) : offline ? (
                  <p id="test-assignment-status" role="status" className="tc-assignment-status">
                    {roster.length} {roster.length === 1 ? 'student' : 'students'} in the cached roster. Reconnect to review recipients and assign this test.
                  </p>
                ) : !roster.length ? (
                  <Alert
                    role="status"
                    aria-describedby="test-assignment-status"
                  >
                    <AlertDescription id="test-assignment-status" className="grid justify-items-start gap-3">
                      <span>
                        <a href={'#/classes/' + selectedClass.id} target="_blank" rel="noreferrer">
                          Add students
                        </a>{' '}
                        before assigning, or save a draft.
                      </span>
                    </AlertDescription>
                  </Alert>
                ) : (
                  <p id="test-assignment-status" role="status" className="tc-assignment-status">
                    {unavailable
                      ? 'Update the selection before assigning.'
                      : !recipientCount
                        ? 'Choose at least one student to assign this test.'
                        : audience === 'selected'
                          ? `${recipientCount} of ${roster.length} selected`
                          : `${recipientCount} ${recipientCount === 1 ? 'student' : 'students'} will receive this test.`}
                    {recipientCount > 0 && !unavailable && !questionCount && (
                      <span className="block">Add a question before assigning.</span>
                    )}
                  </p>
                )}
                {error && <Notice error>{error}</Notice>}
              </CardContent>
              <CardFooter className="tc-panel-footer tc-editor-actions">
                <Button
                  variant="outline"
                  type="submit"
                  value="draft"
                  disabled={draftDisabled}
                >
                  {draftLabel}
                </Button>
                <Button
                  type="button"
                  aria-haspopup="dialog"
                  aria-describedby={
                    selectedClass ? 'test-assignment-status' : undefined
                  }
                  disabled={busy || offline || copyOnly || !canAssign}
                  onClick={event => {
                    if (offlineRef.current) return
                    if (validate(true).success) setConfirmOpen(true)
                    else feedbackForAction(event.currentTarget)('error')
                  }}
                >
                  {busy ? 'Saving…' : 'Assign test'}
                  <ArrowRight data-icon="inline-end" />
                </Button>
              </CardFooter>
            </Card>
          </aside>
        </fieldset>
      </form>
      {!test && <MobileDraftAction label={draftLabel} disabled={draftDisabled || Boolean(recovery) || Boolean(batchNotice)} />}
      <Dialog open={confirmOpen && !offline} onOpenChange={setConfirmOpen}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] min-w-0 gap-0 overflow-y-auto bg-muted p-1 sm:max-w-md">
          <DialogHeader className="flex-row items-center gap-3 px-3 py-3 pr-11">
            <SubjectIcon subject={subject} size={36} />
            <div className="min-w-0 wrap-anywhere">
              <DialogTitle className="font-semibold leading-snug">Assign {title.trim()}?</DialogTitle>
              <p id="confirm-assignment-audience" className="mt-1 text-sm text-muted-foreground">
                {selectedBatches.map(group => group.name).join(', ')} &middot; {recipientCount} {multiple ? 'student assignments' : recipientCount === 1 ? 'student' : 'students'}
              </p>
            </div>
          </DialogHeader>
          <div className="min-w-0 overflow-hidden rounded-lg border bg-background shadow-sm">
            <div className="space-y-3 p-4">
              <p className="font-medium tabular-nums">
                {attemptCount ? 'Attempt any ' + attemptCount + ' of ' : ''}{questionCount} {questionCount === 1 ? 'question' : 'questions'} &middot; {maximum} {Number(maximum) === 1 ? 'mark' : 'marks'}
              </p>
              <DialogDescription className="flex items-start gap-2 text-[0.8125rem] leading-5">
                <LockSimpleIcon aria-hidden size={16} className="mt-0.5 shrink-0" />
                Assigning locks the questions and student list.
              </DialogDescription>
            </div>
            <DialogFooter className="mx-0 mb-0 grid grid-cols-2 gap-3 rounded-none px-4 py-3 [&>button]:h-auto [&>button]:min-h-11 [&>button]:whitespace-normal">
              <Button
                type="button"
                variant="outline"
                onClick={() => setConfirmOpen(false)}
              >
                Keep editing
              </Button>
              <Button
                type="submit"
                form="test-editor"
                value="publish"
                disabled={busy || offline || copyOnly || !canAssign}
              >
                Assign test
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
