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
import { QuestionBank } from './question-bank'
import { Chip } from '../../components/ui/chip'
import { formatQuestion, hasQuestionContent, isQuestionTypeLocked, optionLabels, readQuestion } from './question-text'
import { optionalAttemptCount, testEditorSchema, testLimits } from './validation'
import './teacher.css'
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

export function TestEditor({
  client,
  data,
  refresh,
  test,
  copyFrom,
  userId,
}: SaveProps & { test?: Test; copyFrom?: Test }) {
  const toast = useWorkspaceToast()
  const source = test ?? copyFrom
  const localKey = recoveryKey(userId, test?.id ?? (copyFrom ? `copy-${copyFrom.id}` : 'new'))
  const [recovery, setRecovery] = useState(() => readRecovery(localRecoveryStorage, localKey, editorRecoverySchema))
  const [storageFailed, setStorageFailed] = useState(false)
  const [hasSuggestions, setHasSuggestions] = useState(false)
  const savedSuccessfully = useRef(false)
  const [id, setId] = useState(test?.id ?? null)
  const [title, setTitle] = useState(copyFrom ? `${copyFrom.title.slice(0, testLimits.title - 7)} (copy)` : test?.title ?? '')
  const [subject, setSubject] = useState(matchingSubject(source?.subject ?? '') ?? '')
  const [classId, setClassId] = useState(
    source?.class_id ?? data.classes[0]?.id ?? '',
  )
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
    if (recovery || savedSuccessfully.current) return
    const changed = title !== initial.title || subject !== initial.subject || classId !== initial.classId || maximum !== initial.maximum || requestedCount !== initial.requestedCount || audience !== (initial.recipients === null ? 'class' : 'selected') || JSON.stringify(selected) !== JSON.stringify(initial.recipients ?? []) || JSON.stringify(questions) !== JSON.stringify(initial.questions)
    if (!changed) { clearRecovery(localRecoveryStorage, localKey); return }
    setStorageFailed(!writeRecovery(localRecoveryStorage, localKey, { id, title, subject, classId, maximum, questions, requestedCount, audience, selected, expectedRecipients: savedRecipients.current }))
  }, [id, title, subject, classId, maximum, questions, requestedCount, audience, selected, initial, localKey, recovery])
  function restoreRecovery() {
    if (!recovery) return
    setId(recovery.id)
    setTitle(recovery.title)
    setSubject(recovery.subject)
    setClassId(recovery.classId)
    setMaximum(recovery.maximum)
    setQuestions(recovery.questions)
    setNextQuestion(Math.max(...recovery.questions.map(question => question.id)) + 1)
    setRequestedCount(recovery.requestedCount)
    setAudience(recovery.audience)
    setSelected(recovery.selected)
    savedRecipients.current = recovery.expectedRecipients
    setRecovery(null)
  }
  const audienceChanged = audience === 'class'
    ? initial.recipients !== null
    : initial.recipients === null || selected.length !== initial.recipients.length ||
      initial.recipients.some(id => !selected.includes(id))
  useUnsavedChanges(
    title !== initial.title || subject !== initial.subject || classId !== initial.classId ||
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

  const savedRecipients = useRef(initial.recipients)
  const attemptedPublish = useRef<{ id: string; request: string } | null>(null)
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
    touch('selected')
    setSelected(current => check
      ? Array.from(new Set([...current, ...matchingIds]))
      : current.filter(id => !matchingIds.has(id)))
  }

  const selectedRecipients = roster
    .filter((member) => selected.includes(member.user_id))
    .map((member) => member.user_id)
  const selectedClass = data.classes.find((group) => group.id === classId)
  const titleNearLimit = title.length >= testLimits.title * 0.8
  const recipientCount =
    audience === 'class' ? roster.length : selectedRecipients.length
  const unavailable = audience === 'selected' && selected.length !== selectedRecipients.length
  const canAssign =
    !unavailable &&
    classId !== '' &&
    recipientCount > 0 &&
    questions.some((question) => question.text.trim())
  const questionCount = questions.filter((question) =>
    question.text.trim(),
  ).length
  const subjectLocked = Boolean(subject) && (questions.some(hasQuestionContent) || hasSuggestions)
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
    if (busy) return
    const editorRoute = window.location.hash
    const publish =
      event.nativeEvent instanceof SubmitEvent &&
      event.nativeEvent.submitter instanceof HTMLButtonElement &&
      event.nativeEvent.submitter.value === 'publish'
    setConfirmOpen(false)
    const parsed = validate(publish)
    if (!parsed.success) return
    setBusy(true)
    setSaveAction(publish ? 'publish' : 'draft')
    const notification = toast.loading(publish ? 'Assigning test…' : 'Saving draft…')
    setError('')
    try {
      const { recipients } = parsed.data
      const draft = { ...parsed.data.draft, attempt_count: attemptCount }
      const request = JSON.stringify({ draft, recipients })
      const previous = attemptedPublish.current
      const savedId =
        publish && previous?.request === request
          ? previous.id
          : await saveDraft(client, id, draft, recipients, savedRecipients.current)
      savedRecipients.current = recipients
      setId(savedId)
      if (publish) {
        setStorageFailed(!writeRecovery(localRecoveryStorage, localKey, { id: savedId, title, subject, classId, maximum, questions, requestedCount, audience, selected, expectedRecipients: recipients }))
        attemptedPublish.current = { id: savedId, request }
        await publishTest(client, savedId, recipients, draft)
      }
      savedSuccessfully.current = true
      clearRecovery(localRecoveryStorage, localKey)
      clearRecovery(localRecoveryStorage, localKey + ':generation')
      toast.success(publish ? 'Test assigned.' : 'Draft saved.', { id: notification })
      const refreshed = await refresh()
      if (window.location.hash === editorRoute) {
        window.location.hash =
          publish && refreshed ? teacherTestPath(savedId, true) : '/tests'
      }
    } catch (cause) {
      const conflict = typeof cause === 'object' && cause !== null && 'code' in cause && cause.code === '40001'
      toast.error(conflict ? 'This draft changed. Review the latest version.' : publish ? 'Test wasn’t assigned. Check the form and try again.' : 'Draft wasn’t saved. Try again.', { id: notification })
      setError(conflict
        ? 'This draft changed. Copy any unsaved edits, then reopen the draft and check its recipients.'
        : errorMessage(cause))
    } finally {
      setBusy(false)
      setSaveAction(null)
    }
  }

  return (
    <div className="tc-page tc-editor-page">
      <PageHeader
        title={test ? 'Edit draft' : 'Create test'}
      />
      {recovery && <Notice>
        <p>Unsaved edits were found on this device. Restore them or continue with the saved version. Review restored content before saving.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button type="button" onClick={restoreRecovery}>Restore edits</Button>
          <Button type="button" variant="outline" onClick={() => { clearRecovery(localRecoveryStorage, localKey); clearRecovery(localRecoveryStorage, localKey + ':generation'); setRecovery(null) }}>Discard local edits</Button>
        </div>
      </Notice>}
      {storageFailed && <Notice error>Device recovery is unavailable. Save your draft before leaving this page.</Notice>}
      <form id="test-editor" onSubmit={save} noValidate aria-busy={busy}>
        <fieldset className="tc-editor" disabled={busy || Boolean(recovery)}>
          <div className="tc-editor-main">
            <Card
              className="tc-panel"
              role="region"
              aria-label="Test details"
            >
              <CardContent className="tc-panel-body tc-details-container">
                <FieldGroup className="tc-editor-details">
                  <Field data-invalid={Boolean(fields.title)}>
                    <FieldLabel htmlFor="test-title">Test title</FieldLabel>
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
                      options={testSubjects.map(name => ({ id: name, name }))}
                      value={subject}
                      error={fields.subject}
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
                  {subjectLocked && <FieldDescription>Subject is locked while questions or AI suggestions contain content. Clear them to change it.</FieldDescription>}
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
                {!recovery && <GenerateQuestions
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
                    label="Students must attempt"
                    className="mb-3 sm:flex-row sm:items-center sm:[&>button]:w-44"
                    value={String(attemptCount ?? 'all')}
                    options={[
                      { id: 'all', name: 'All ' + questionCount + ' questions' },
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
                <QuestionBank tests={data.tests} subject={subject} existing={existingQuestions} remaining={testLimits.questions - questions.filter(hasQuestionContent).length} disabled={busy || Boolean(recovery)} onAdd={addQuestions} />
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
                >
                  Assignment
                </CardTitle>
              </CardHeader>
              <CardContent className="tc-panel-body">
                <SelectField
                  label="Class"
                  error={fields.class_id}
                  options={data.classes}
                  value={classId}
                  isDisabled={busy || id !== null}
                  onChange={(selectedClass) => {
                    touch('class_id')
                    setStudentSearch('')
                    setClassId(selectedClass)
                    setSelected([])
                  }}
                />
                {(roster.length > 0 || audience === 'selected') && (
                  <FieldSet data-invalid={Boolean(fields.selected)}>
                    <FieldLegend variant="label">Assign to</FieldLegend>
                    <RadioGroup
                      value={audience}
                      onValueChange={(value) => {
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
                          disabled={checkedMatches === matches.length} onClick={() => selectMatches(true)}>
                          {query ? `Select matches (${matches.length})` : 'Select all'}
                        </Button>
                        <Button type="button" variant="ghost" size="sm" className="px-1"
                          disabled={!checkedMatches} onClick={() => selectMatches(false)}>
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
                          isDisabled={busy}
                          onChange={(checked) => {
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
                        <StudentProfileLink studentId={member.user_id} name={member.display_name} />
                      </div>
                    ))}
                  </div>
                )}
                {unavailable && (
                  <Alert>
                    <AlertTitle>The class roster changed</AlertTitle>
                    <AlertDescription>
                      Some selected students are no longer in this class. Remove them before saving or assigning.
                      <Button type="button" variant="outline" disabled={busy} onClick={() => {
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
                {!selectedClass ? (
                  <Alert role="status">
                    <AlertTitle>Choose a class</AlertTitle>
                    <AlertDescription>
                      Select a class before saving or assigning this test.
                    </AlertDescription>
                  </Alert>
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
                  disabled={busy}
                >
                  {saveAction === 'draft' ? 'Saving draft…' : 'Save draft'}
                </Button>
                <Button
                  type="button"
                  aria-haspopup="dialog"
                  aria-describedby={
                    selectedClass ? 'test-assignment-status' : undefined
                  }
                  disabled={busy || !canAssign}
                  onClick={() => {
                    if (validate(true).success) setConfirmOpen(true)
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
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Assign {title.trim()}?</DialogTitle>
            <DialogDescription>
              {selectedClass?.name} · {recipientCount} {recipientCount === 1 ? 'student' : 'students'} ·{' '}
              {attemptCount && 'Attempt any ' + attemptCount + ' of '}{questionCount} {questionCount === 1 ? 'question' : 'questions'} ·{' '}
              {maximum} {Number(maximum) === 1 ? 'mark' : 'marks'}
            </DialogDescription>
          </DialogHeader>
          <p>Assigning locks the questions and student list.</p>
          <DialogFooter>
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
              disabled={busy || !canAssign}
            >
              Assign test
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
