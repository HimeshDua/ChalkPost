import { Tooltip, TooltipContent, TooltipTrigger } from '../../components/ui/tooltip'
import { useOnReturn } from '../../hooks/use-on-return'
import { ProviderLogo } from './provider-logo'
import { optionLabels, readQuestion } from '../tests/question-text'
import { Dot } from '../../components/dot'
import { librarySubjects, matchingSubject } from '../../domain/subjects'
import { useWorkspaceToast } from '../../components/workspace-notifications'
import { useEffect, useRef, useState } from 'react'
import { z } from 'zod'
import type { Backend } from '../../data/backend'
import { CheckOption, Notice, SelectField } from '../../components/classroom'
import { Button } from '../../components/ui/button'
import { Textarea } from '../../components/ui/textarea'
import { Input } from '../../components/ui/input'
import { Field, FieldLabel } from '../../components/ui/field'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '../../components/ui/dialog'
import { Skeleton } from '../../components/ui/skeleton'
import { Progress } from '../../components/ui/progress'
import { testLimits } from '../tests/validation'
import { invoke, names, provider } from './api'
import { batch, generateBatches, kinds, requestedCount } from './generation'
import { clearRecovery, generationRecoverySchema, localRecoveryStorage, readRecovery, writeRecovery } from '../tests/editor-recovery'
type Item = { id: string; name: string }
type Props = {
  client: Backend
  subject: string
  existing: string[]
  disabled: boolean
  onAdd: (subject: string, items: string[]) => void
  recoveryKey: string
  onPendingChange: (pending: boolean) => void
}
export function GenerateQuestions({ client, subject, existing, disabled, onAdd, recoveryKey, onPendingChange }: Props) {
  const toast = useWorkspaceToast()
  const [recovered] = useState(() => {
    const value = readRecovery(localRecoveryStorage, recoveryKey, generationRecoverySchema)
    return value?.subject === subject ? value : null
  })
  const [open, setOpen] = useState(false)
  const [subjects, setSubjects] = useState<ReturnType<typeof librarySubjects>>(librarySubjects([]))
  const [sources, setSources] = useState<Item[]>([])
  const [providers, setProviders] = useState<{ id: z.infer<typeof provider>; name: string }[]>([])
  const [subjectKey, setSubjectKey] = useState(recovered?.subjectKey ?? subject)
  const [sourceIds, setSourceIds] = useState<string[]>(recovered?.sourceIds ?? [])
  const [model, setModel] = useState(recovered?.model ?? '')
  const [selectedModels, setSelectedModels] = useState<
    Partial<Record<z.infer<typeof provider>, string>>
  >({})
  const [kind, setKind] = useState(recovered?.kind ?? 'mcq')
  const [guidance, setGuidance] = useState(recovered?.guidance ?? '')
  const [topic, setTopic] = useState(recovered?.topic ?? '')
  const [count, setCount] = useState(recovered?.count ?? String(Math.min(5, testLimits.questions - existing.length)))
  const [loading, setLoading] = useState(true)
  const [reading, setReading] = useState(false)
  const [failure, setFailure] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState(recovered?.items.length ? 'Completed questions were recovered from this device. Review them or continue generating.' : '')
  const [storageFailed, setStorageFailed] = useState(false)
  const [attempt, retry] = useState(0)
  const [items, setItems] = useState<string[]>(recovered?.items ?? [])
  const [chosen, setChosen] = useState<string[]>(recovered?.chosen ?? [])
  const [busy, setBusy] = useState(false)
  const active = useRef<AbortController | null>(null)
  const remaining = testLimits.questions - existing.length
  const total = requestedCount(count, remaining)
  const reviewing = items.length > 0
  const hasProvider = Boolean(model)
  const selected = subjects.find((item) => item.key === subjectKey)
  const subjectId = selected?.id
  const name = selected?.name ?? ''
  const setup = !hasProvider
    ? 'provider'
    : !subjectId || (!reading && !sources.length)
      ? 'materials'
      : null
  useEffect(() => { onPendingChange(busy || items.length > 0) }, [busy, items.length, onPendingChange])
  useEffect(() => {
    if (!items.length) return
    setStorageFailed(!writeRecovery(localRecoveryStorage, recoveryKey, { subject, subjectKey, sourceIds, model, kind, topic, guidance, count, items, chosen }))
  }, [recoveryKey, subject, subjectKey, sourceIds, model, kind, topic, guidance, count, items, chosen])
  useEffect(() => () => active.current?.abort(), [])
  useEffect(() => {
    if (!open) return
    const c = new AbortController()
    setLoading(true)
    setFailure('')
    Promise.all([
      client.from('subjects').select('id,name').order('name').order('id').abortSignal(c.signal),
      invoke(
        client,
        'generate-questions',
        { action: 'status' },
        z.object({
          providers: z.array(provider),
          selected: z.partialRecord(provider, z.string()).default({}),
        }),
        c.signal,
      ),
    ])
      .then(([list, status]) => {
        if (c.signal.aborted) return
        if (status.providers.length && list.error) throw Error('Could not load subjects.')
        const rows = librarySubjects(list.data ?? [])
        setReading(Boolean(status.providers.length))
        setSubjects(rows)
        setSubjectKey(
          rows.find((item) => item.name === (matchingSubject(subject) ?? subject))?.key ?? '',
        )
        const options = status.providers.map((id) => ({ id, name: names[id] }))
        setSelectedModels(status.selected)
        setProviders(options)
        setModel((old) => (options.some((o) => o.id === old) ? old : (options[0]?.id ?? '')))
      })
      .catch((e) => {
        if (!c.signal.aborted) setFailure(e.message)
      })
      .finally(() => {
        if (!c.signal.aborted) setLoading(false)
      })
    return () => c.abort()
  }, [open, client, attempt, subject])
  useEffect(() => {
    if (!open || loading || !subjectId || !hasProvider) return
    const c = new AbortController()
    setReading(true)
    setSources([])
    client
      .from('subject_sources')
      .select('id,title')
      .eq('subject_id', subjectId)
      .order('title')
      .abortSignal(c.signal)
      .then(({ data, error }) => {
        if (c.signal.aborted) return
        setReading(false)
        if (error) {
          setFailure('Could not load materials.')
          return
        }
        setSources(data.map((s) => ({ id: s.id, name: s.title })))
        setSourceIds((old) => old.filter((id) => data.some((s) => s.id === id)))
      })
    return () => c.abort()
  }, [client, open, subjectId, loading, hasProvider, attempt])
  function refreshSetup() {
    setError('')
    setFailure('')
    setLoading(true)
    retry((x) => x + 1)
  }
  useOnReturn(() => {
    if (open && !busy && !reviewing && !loading) refreshSetup()
  })

  async function generate() {
    if (active.current || !subjectId || name !== subject || reading || setup || !total || !sourceIds.length) return
    const c = new AbortController()
    active.current = c
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await generateBatches({
        total,
        existing,
        completed: items,
        signal: c.signal,
        request: async (count, exclude) =>
          (
            await invoke(
              client,
              'generate-questions',
              {
                provider: model,
                subjectId,
                sourceIds,
                topic: topic.trim(),
                ...(guidance.trim() && { guidance: guidance.trim() }),
                kind,
                count,
                exclude,
              },
              batch,
              c.signal,
            )
          ).questions,
        accept: (all, fresh) => {
          // Keep each completed batch even if navigation unmounts the dialog immediately.
          setStorageFailed(!writeRecovery(localRecoveryStorage, recoveryKey, { subject, subjectKey, sourceIds, model, kind, topic, guidance, count, items: all, chosen: all }))
          setItems(all)
          setChosen((old) => [...old, ...fresh])
        },
      })
    } catch (e) {
      if (!c.signal.aborted) {
        setError((e as Error).message)
      }
    } finally {
      if (active.current === c) {
        active.current = null
        setBusy(false)
      }
    }
  }
  function stop() {
    active.current?.abort()
    active.current = null
    setBusy(false)
    setNotice('Generation stopped. Any completed questions are kept for review.')
  }
  function clear() {
    clearRecovery(localRecoveryStorage, recoveryKey)
    setItems([])
    setChosen([])
    setError('')
    setNotice('')
  }
  const triggerLabel = items.length
    ? `Review generated questions (${items.length})`
    : 'Generate with AI'
  const subjectPicker = <p className="text-sm"><span className="font-medium">Subject</span> · {subject}</p>
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!busy) setOpen(next)
      }}
    >
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="relative h-11 w-auto shrink-0 px-2"
              aria-label={triggerLabel}
              aria-haspopup="dialog"
              aria-expanded={open}
              disabled={disabled || (!remaining && !reviewing)}
              onClick={() => {
                if (!items.length) {
                  setSubjectKey(subject)
                  setLoading(true)
                }
                setOpen(true)
              }}
            >
              <span aria-hidden="true" className="flex items-center -space-x-1">
                {(['openai', 'grok', 'groq', 'gemini'] as const).map((id) => (
                  <span key={id} className="grid size-7 place-items-center rounded-full bg-card ring-2 ring-card">
                    <ProviderLogo id={id} size={19} />
                  </span>
                ))}
              </span>
              {items.length > 0 && (
                <span
                  aria-hidden="true"
                  className="cp-label cp-label-blue absolute -right-1 -top-1"
                >
                  {items.length}
                </span>
              )}
            </Button>
          }
        />
        <TooltipContent>{triggerLabel}</TooltipContent>
      </Tooltip>
      <DialogContent
        showCloseButton={!busy}
        className="min-w-0 [&>*]:min-w-0 wrap-anywhere max-h-[90dvh] overflow-y-auto overscroll-contain sm:max-w-xl"
        onKeyDown={(e) => {
          if (e.key === 'Enter' && e.target instanceof HTMLInputElement) e.preventDefault()
        }}
      >
        <DialogHeader>
          <DialogTitle>{items.length ? 'Review questions' : 'Generate questions'}</DialogTitle>
          <DialogDescription className={!reviewing && setup ? 'sr-only' : undefined}>
            {reviewing
              ? 'Check each question before adding it to your draft.'
              : 'Review questions before adding them to your test.'}
          </DialogDescription>
        </DialogHeader>
        {failure && !items.length ? (
          <Notice error>
            {failure}{' '}
            <Button type="button" variant="outline" onClick={refreshSetup}>
              Retry
            </Button>
          </Notice>
        ) : loading && !items.length ? (
          <Skeleton className="h-40" />
        ) : !reviewing && setup ? (
          <>
            {setup === 'materials' && subjects.length > 1 && subjectPicker}
            <div className="rounded-lg border bg-muted/50 p-4">
              <div role="status">
                <div className="mb-2">
                  <Dot pose={setup === 'provider' ? 'think' : 'search'} compact />
                </div>
                <p className="font-semibold">
                  {setup === 'provider' ? 'AI isn’t configured yet' : 'No materials for ' + name}
                </p>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                  {setup === 'provider'
                    ? 'Add a provider key in AI settings.'
                    : 'Add a source in the library.'}{' '}
                  Return here when you’re done. Your draft stays open.
                </p>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button
                  nativeButton={false}
                  render={
                    <a
                      href={setup === 'provider' ? '#/providers' : '#/library'}
                      target="_blank"
                      rel="noreferrer"
                    />
                  }
                >
                  {setup === 'provider' ? 'Open AI settings' : 'Open subject library'}
                  <span className="sr-only"> in a new tab</span>
                </Button>
              </div>
            </div>
          </>
        ) : reading && !reviewing ? (
          <Skeleton className="h-40" role="status" aria-label="Loading materials" />
        ) : (
          <>
            {!items.length && (
              <fieldset disabled={busy} className="grid min-w-0 gap-3">
                {providers.length === 1 ? (
                  <p className="flex items-center gap-2 text-sm">
                    <ProviderLogo id={providers[0].id} size={18} />
                    {providers[0].name}
                  </p>
                ) : (
                  <fieldset className="min-w-0">
                    <legend className="mb-2 text-sm font-medium">Provider</legend>
                    <div className="grid auto-cols-fr grid-flow-col gap-2">
                      {providers.map(({ id, name }) => (
                        <label
                          key={id}
                          className="relative flex min-h-11 min-w-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-md border px-1 py-2 text-sm sm:flex-row sm:gap-2 hover:bg-muted has-checked:font-semibold has-checked:border-primary has-checked:bg-primary/5 has-focus-visible:ring-2 has-focus-visible:ring-ring"
                        >
                          <input
                            type="radio"
                            name="generation-provider"
                            className="sr-only accent-primary sm:not-sr-only"
                            aria-label={name}
                            value={id}
                            checked={model === id}
                            onChange={() => {
                              setModel(id)
                              setError('')
                              setNotice('')
                            }}
                          />
                          <ProviderLogo id={id} size={18} />
                          <span className="sm:hidden">
                            {id === 'gemini' ? 'Gemini' : id === 'groq' ? 'Groq' : id === 'grok' ? 'Grok' : 'OpenAI'}
                          </span>
                          <span className="hidden sm:inline">{name}</span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                )}
                {selectedModels[model as z.infer<typeof provider>] && (
                  <p className="text-xs leading-5 text-muted-foreground wrap-anywhere">
                    Model · {selectedModels[model as z.infer<typeof provider>]}
                  </p>
                )}
                {subjectPicker}
                <fieldset className="grid min-w-0 gap-1">
                  <legend className="sr-only">Materials</legend>
                  <div className="flex items-center justify-between gap-2">
                    <span className="mr-auto text-sm font-medium">Materials</span>
                    {sources.length > 1 && (
                      <Button
                        type="button"
                        size="sm"
                        variant="link"
                        className="w-fit px-1"
                        onClick={() =>
                          setSourceIds(
                            sourceIds.length ? [] : sources.slice(0, 100).map((s) => s.id),
                          )
                        }
                      >
                        {sourceIds.length
                          ? 'Clear selection'
                          : sources.length > 100
                            ? 'Select first 100'
                            : 'Select all'}
                      </Button>
                    )}
                  </div>
                  <div className="grid max-h-40 gap-2 overflow-auto rounded-md border p-3 wrap-anywhere">
                    {sources.map((s) => (
                      <CheckOption
                        key={s.id}
                        checked={sourceIds.includes(s.id)}
                        isDisabled={busy || (!sourceIds.includes(s.id) && sourceIds.length >= 100)}
                        onChange={(yes) =>
                          setSourceIds((old) =>
                            yes ? [...old, s.id] : old.filter((id) => id !== s.id),
                          )
                        }
                      >
                        {s.name}
                      </CheckOption>
                    ))}
                  </div>
                </fieldset>
                <Field>
                  <FieldLabel htmlFor="ai-topic">Topic or chapter (optional)</FieldLabel>
                  <Input
                    id="ai-topic"
                    maxLength={500}
                    value={topic}
                    onChange={(e) => {
                      setTopic(e.target.value)
                      setError('')
                    }}
                    placeholder="e.g. Series circuits"
                  />
                </Field>
                <div className="grid items-start gap-3 min-[370px]:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)]">
                  <SelectField
                    label="Question type"
                    options={Object.entries(kinds).map(([id, name]) => ({ id, name }))}
                    value={kind}
                    onChange={(value) => {
                      setKind(value)
                      setError('')
                    }}
                  />
                  <Field>
                    <FieldLabel htmlFor="ai-count">Questions (1–{remaining})</FieldLabel>
                    <Input
                      id="ai-count"
                      inputMode="numeric"
                      value={count}
                      aria-invalid={!total}
                      aria-describedby={!total ? 'ai-count-hint' : undefined}
                      onChange={(e) => {
                        if (!/^[0-9]*$/.test(e.target.value)) return
                        setCount(e.target.value)
                        setError('')
                      }}
                    />
                    {!total && (
                      <span id="ai-count-hint" className="text-sm text-destructive">
                        Enter a whole number from 1 to {remaining}.
                      </span>
                    )}
                  </Field>
                </div>
                <Field>
                  <FieldLabel htmlFor="ai-guidance">Instructions (optional)</FieldLabel>
                  <Textarea
                    id="ai-guidance"
                    rows={2}
                    maxLength={500}
                    className="max-h-32 resize-y"
                    placeholder="Make the questions challenging. Focus on the Doppler effect and include calculations."
                    value={guidance}
                    onChange={(e) => {
                      setGuidance(e.target.value)
                      setError('')
                    }}
                  />
                </Field>
                <div className="space-y-1 text-xs leading-5 text-muted-foreground">
                  <p>
                    Remove personal details before generating. Provider fees may apply.
                    {total > 10 && ' This uses ' + Math.ceil(total / 10) + ' requests.'}
                  </p>
                  <details>
                    <summary className="w-fit cursor-pointer rounded-sm py-1 font-medium text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring">
                      What gets shared with the AI provider?
                    </summary>
                    <p>
                      ChalkPost sends excerpts from your selected materials, any topic and
                      instructions you enter, and parts of existing questions to help avoid repeats.
                    </p>
                  </details>
                </div>
              </fieldset>
            )}
            {!!items.length && (
              <>
                <p>
                  {chosen.length} selected · {name}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  className="w-fit"
                  onClick={() => setChosen(chosen.length ? [] : items)}
                >
                  {chosen.length ? 'Clear selection' : 'Select all'}
                </Button>
                {chosen.length > remaining && (
                  <Notice error>Choose at most {remaining} questions.</Notice>
                )}
                <div className="grid gap-3">
                  {items.map((text, i) => {
                    const question = readQuestion(text)
                    return (
                      <div
                        key={text}
                        style={{ animationDelay: Math.min(i, 4) * 35 + 'ms' }}
                        className="cp-question-reveal min-w-0 rounded-lg border p-3 [&>[data-slot=field]]:items-start [&_[role=checkbox]]:mt-0.5"
                      >
                        <CheckOption
                          checked={chosen.includes(text)}
                          onChange={(yes) =>
                            setChosen((old) => (yes ? [...old, text] : old.filter((t) => t !== text)))
                          }
                        >
                          <span className="grid min-w-0 gap-2 leading-5 wrap-anywhere">
                            <span className="whitespace-pre-wrap font-semibold">
                              <span className="sr-only">Include question </span>{i + 1}. {question.text}
                            </span>
                            {question.options && (
                              <span className="grid gap-1 ps-4 font-normal">
                                {question.options.map((option, index) => (
                                  <span key={optionLabels[index]} className="flex gap-2">
                                    <span className="text-muted-foreground">{optionLabels[index]}.</span>
                                    <span className="min-w-0">{option}</span>
                                  </span>
                                ))}
                              </span>
                            )}
                          </span>
                        </CheckOption>
                      </div>
                    )
                  })}
                </div>
              </>
            )}
            {notice && (
              <p role="status" className="text-sm text-muted-foreground">
                {notice}
              </p>
            )}
            {storageFailed && <Notice error>Device recovery is unavailable. Add completed questions to your draft and save it before leaving.</Notice>}
            {error && (
              <Notice error>
                <p>{error}</p>
                {items.length > 0 && (
                  <p className="mt-1">Your completed questions are kept for review.</p>
                )}
                <a
                  className="mt-2 inline-block underline underline-offset-4"
                  href="#/providers"
                  target="_blank"
                  rel="noreferrer"
                >
                  Review model in AI settings<span className="sr-only"> in a new tab</span>
                </a>
              </Notice>
            )}
            <div className="sticky -bottom-4 -mx-4 -mb-4 grid gap-2 border-t bg-popover px-4 py-3">
              {busy ? (
                <>
                  <p role="status" className="dot-row">
                    Generating · {items.length} of {total} ready
                    <Dot pose="think" compact />
                  </p>
                  <Progress aria-label="Questions generated" value={items.length} max={total} />
                  <Button type="button" variant="outline" onClick={stop}>
                    Stop generation
                  </Button>
                </>
              ) : (
                <div className="flex flex-wrap justify-end gap-2">
                  {!items.length && !sourceIds.length && (
                    <span className="mr-auto self-center text-xs text-muted-foreground">
                      Select a source to continue.
                    </span>
                  )}
                  {!!items.length && (
                    <Button type="button" variant="ghost" onClick={clear}>
                      Discard suggestions
                    </Button>
                  )}
                  {items.length < total && (
                    <Button
                      type="button"
                      variant={items.length ? 'outline' : 'default'}
                      disabled={loading || !sourceIds.length || !subjectId || name !== subject || !model || reading || !total}
                      onClick={() => void generate()}
                    >
                      {items.length ? 'Continue generating' : 'Generate'}
                    </Button>
                  )}
                  {!!items.length && (
                    <Button
                      type="button"
                      disabled={name !== subject || !chosen.length || chosen.length > remaining}
                      onClick={() => {
                        onAdd(
                          name,
                          items.filter((q) => chosen.includes(q)),
                        )
                        toast.success('Selected questions added. Review them before assigning.')
                        clear()
                        setOpen(false)
                      }}
                    >
                      Add selected ({chosen.length})
                    </Button>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
