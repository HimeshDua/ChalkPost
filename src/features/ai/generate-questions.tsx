import { SparkleIcon } from '@phosphor-icons/react/dist/csr/Sparkle'
import { ShieldCheckIcon } from '@phosphor-icons/react/dist/csr/ShieldCheck'
import { DisclosureCaret } from '../../components/disclosure-caret'
import { PlusIcon } from '@phosphor-icons/react/dist/csr/Plus'
import './generate-questions.css'
import { SubjectIcon } from '../../components/subject-icon'
import { Tooltip, TooltipContent, TooltipTrigger } from '../../components/ui/tooltip'
import { useOnReturn } from '../../hooks/use-on-return'
import { feedbackForAction } from '../../lib/haptics'
import { ProviderLogo } from './provider-logo'
import { optionLabels, readQuestion } from '../tests/question-text'
import { Dot } from '../../components/dot'
import { librarySubjects, matchingSubject } from '../../domain/subjects'
import { useWorkspaceToast } from '../../components/workspace-notifications'
import { useEffect, useRef, useState } from 'react'
import { z } from 'zod'
import { errorMessage, type Backend } from '../../data/backend'
import { loadPages } from '../../data/load-pages'
import { CheckOption, Notice, SelectField } from '../../components/classroom'
import { Button, buttonVariants } from '../../components/ui/button'
import { Textarea } from '../../components/ui/textarea'
import { Input } from '../../components/ui/input'
import { Field, FieldLabel } from '../../components/ui/field'
import {
  Dialog,
  DialogContent,
  DialogClose,
  DialogTitle,
  DialogDescription,
} from '../../components/ui/dialog'
import { Skeleton } from '../../components/ui/skeleton'
import { LoadingRegion, LoadingRows } from '../../components/loading-layout'
import { Progress } from '../../components/ui/progress'
import { testLimits } from '../tests/validation'
import { invoke, names, provider, readGenerationStatus } from './api'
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
  const [sourceList, setSources] = useState<{ subjectId: string; rows: Item[] } | null>(null)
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
  const [setupReady, setSetupReady] = useState(false)
  const [reading, setReading] = useState(false)
  const [failure, setFailure] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState(recovered?.items.length ? 'Completed questions were recovered from this device. Review them or continue generating.' : '')
  const [storageFailed, setStorageFailed] = useState(false)
  const [attempt, retry] = useState(0)
  const [items, setItems] = useState<string[]>(recovered?.items ?? [])
  const [chosen, setChosen] = useState<string[]>(recovered?.chosen ?? [])
  const [batchStart, setBatchStart] = useState(items.length)
  const [busy, setBusy] = useState(false)
  const active = useRef<AbortController | null>(null)
  const panel = useRef<HTMLDivElement>(null)
  const remaining = testLimits.questions - existing.length
  const total = requestedCount(count, remaining)
  const reviewing = items.length > 0
  const showingResults = busy || reviewing
  const hasProvider = Boolean(model)
  const selected = subjects.find((item) => item.key === subjectKey)
  const subjectId = selected?.id
  const sourceReady = Boolean(subjectId && sourceList?.subjectId === subjectId)
  const sources = sourceReady ? sourceList?.rows ?? [] : []
  const name = selected?.name ?? ''
  const setup = !hasProvider
    ? 'provider'
    : !subjectId || (sourceReady && !reading && !sources.length)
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
      loadPages((from, to) =>
        client.from('subjects').select('id,name')
          .order('name').order('id').range(from, to).abortSignal(c.signal), c.signal)
        .catch(() => null),
      readGenerationStatus(client, c.signal),
    ])
      .then(([list, status]) => {
        if (c.signal.aborted) return
        if (status.providers.length && !list) throw Error('Could not load subjects.')
        const rows = librarySubjects(list ?? [])
        setSubjects(rows)
        setSubjectKey(
          rows.find((item) => item.name === (matchingSubject(subject) ?? subject))?.key ?? '',
        )
        const options = status.providers.map((id) => ({ id, name: names[id] }))
        setSelectedModels(status.selected)
        setProviders(options)
        setModel((old) => (options.some((o) => o.id === old) ? old : (options[0]?.id ?? '')))
        setSetupReady(true)
      })
      .catch(() => {
        if (!c.signal.aborted) setFailure('Could not update AI providers and subjects. Check your connection and try again.')
      })
      .finally(() => {
        if (!c.signal.aborted) setLoading(false)
      })
    return () => c.abort()
  }, [open, client, attempt, subject])
  useEffect(() => {
    if (!open || loading) return
    if (!subjectId || !hasProvider) {
      setReading(false)
      return
    }
    const c = new AbortController()
    setReading(true)
    void loadPages((from, to) =>
      client.from('subject_sources').select('id,title').eq('subject_id', subjectId)
        .order('title').order('id').range(from, to).abortSignal(c.signal), c.signal)
      .then(rows => {
        if (c.signal.aborted) return
        setSources({ subjectId, rows: rows.map(s => ({ id: s.id, name: s.title })) })
        const available = new Set(rows.map(s => s.id))
        setSourceIds(old => old.filter(id => available.has(id)))
      })
      .catch(() => {
        if (!c.signal.aborted) setFailure('Could not update materials for this subject. Check your connection and try again.')
      })
      .finally(() => {
        if (!c.signal.aborted) setReading(false)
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
    if (active.current || !subjectId || name !== subject || loading || reading || failure || setup || !total || !sourceIds.length) return
    const feedback = feedbackForAction(panel.current)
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
          setBatchStart(all.length - fresh.length)
          setItems(all)
          setChosen((old) => [...old, ...fresh])
        },
      })
      if (!c.signal.aborted) feedback('success')
    } catch (e) {
      if (!c.signal.aborted) {
        setError(errorMessage(e))
        feedback('error')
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
    ? `Review AI questions (${items.length})`
    : 'Generate with AI'
  const stopButton = useRef<HTMLButtonElement>(null)
  const wasBusy = useRef(false)
  useEffect(() => {
    if (busy) stopButton.current?.focus({ preventScroll: true })
    else if (wasBusy.current && document.activeElement === document.body) {
      panel.current?.focus({ preventScroll: true })
    }
    wasBusy.current = busy
  }, [busy])
  useEffect(() => {
    if (open) panel.current?.scrollTo({ top: 0 })
  }, [open, showingResults])
  const modelName = selectedModels[model as z.infer<typeof provider>]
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
              variant="outline"
              size="sm"
              className="tc-generate-questions h-auto min-h-9 max-w-full gap-2 whitespace-normal py-1.5"
              aria-label={triggerLabel}
              aria-haspopup="dialog"
              aria-expanded={open}
              disabled={disabled || (!remaining && !reviewing)}
              onClick={() => {
                if (!items.length) {
                  setLoading(true)
                }
                setOpen(true)
              }}
            >
              <span aria-hidden="true" className="flex shrink-0 items-center -space-x-1.5">
                {provider.options.map(id => (
                  <span key={id} className="grid size-6 place-items-center rounded-full bg-card ring-1 ring-border">
                    <ProviderLogo id={id} size={15} />
                  </span>
                ))}
              </span>
              {triggerLabel}
            </Button>
          }
        />
        <TooltipContent>{triggerLabel}</TooltipContent>
      </Tooltip>
      <DialogContent
        showCloseButton={!busy}
        className="ai-question-dialog min-w-0 gap-0 rounded-xl bg-muted p-1 sm:max-w-xl"
        onKeyDown={(e) => {
          if (e.key === 'Enter' && e.target instanceof HTMLInputElement) e.preventDefault()
        }}
      >
        <div className="flex min-w-0 items-center gap-3 px-3 py-3 pr-12">
          <SubjectIcon subject={subject} size={38} />
          <div className="min-w-0">
            <DialogTitle className="text-base font-semibold leading-snug">
              {reviewing ? 'Review questions' : busy ? 'Generating questions' : 'Generate questions'}
            </DialogTitle>
            <DialogDescription className="mt-0.5 text-[0.8125rem] wrap-anywhere">
              {subject}
            </DialogDescription>
          </div>
        </div>
        <div ref={panel} tabIndex={-1} className="ai-question-panel">
          {failure && (reviewing || (setupReady && sourceReady)) && (
            <Notice error>
              {failure}{' '}
              <Button type="button" variant="outline" disabled={loading || reading} onClick={refreshSetup}>Try again</Button>
            </Notice>
          )}
          {(loading || reading) && setupReady && sourceReady && (
            <p role="status" className="text-sm text-muted-foreground">Updating providers and materials…</p>
          )}
          {failure && !items.length && (!setupReady || !sourceReady) ? (
            <Notice error>
              {failure}{' '}
              <Button type="button" variant="outline" disabled={loading || reading} onClick={refreshSetup}>
                Try again
              </Button>
            </Notice>
          ) : loading && !setupReady && !items.length ? (
            <LoadingRegion label="Loading question generation settings" className="space-y-4">
              <div className="flex gap-2"><Skeleton className="h-11 flex-1" /><Skeleton className="h-11 flex-1" /></div>
              <LoadingRows count={3} />
              <Skeleton className="h-10 w-full" />
            </LoadingRegion>
          ) : !reviewing && setup ? (
            <>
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
                  <a
                    className={buttonVariants()}
                    href={setup === 'provider' ? '#/providers' : '#/library'}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {setup === 'provider' ? 'Open AI settings' : 'Open subject library'}
                    <span className="sr-only"> in a new tab</span>
                  </a>
                </div>
              </div>
            </>
          ) : !sourceReady && subjectId && hasProvider && !reviewing ? (
            <LoadingRegion label="Loading materials"><LoadingRows count={3} /></LoadingRegion>
          ) : (
            <>
              {!showingResults && (
                <fieldset disabled={busy || loading || reading || Boolean(failure)} className="grid min-w-0 gap-4">
                  <fieldset className="min-w-0">
                    <legend className="mb-2 text-sm font-medium">AI provider</legend>
                    {providers.length === 1 ? (
                      <p className="flex items-center gap-2 text-sm">
                        <ProviderLogo id={providers[0].id} size={20} />
                        {providers[0].name}
                      </p>
                    ) : (
                      <div className="ai-provider-options">
                        {providers.map(({ id, name }) => (
                          <label key={id}>
                            <input
                              type="radio"
                              name="generation-provider"
                              className="sr-only"
                              value={id}
                              checked={model === id}
                              onChange={() => {
                                setModel(id)
                                setError('')
                                setNotice('')
                              }}
                            />
                            <ProviderLogo id={id} size={20} />
                            <span>{name}</span>
                          </label>
                        ))}
                      </div>
                    )}
                    {modelName && <p className="mt-2 text-xs text-muted-foreground wrap-anywhere"><span className="sr-only">Model </span>{modelName}</p>}
                  </fieldset>
                  <fieldset className="grid min-w-0 gap-1">
                    <legend className="sr-only">Materials</legend>
                    <div className="flex flex-wrap items-center gap-x-2">
                      <span className="mr-auto text-sm font-medium">Materials<span role="status" className="sr-only">{sourceIds.length ? " " + sourceIds.length + " selected" : " Select at least one"}</span>{sourceIds.length === 100 && <span className="ml-2 text-xs text-muted-foreground">Limit reached</span>}</span>
                      {sourceIds.length > 0 && (
                        <Button type="button" size="sm" variant="link" className="px-1" onClick={() => setSourceIds([])}>
                          Clear
                        </Button>
                      )}
                      {sources.length > 1 && sources.length <= 100 && sourceIds.length < sources.length && (
                        <Button type="button" size="sm" variant="link" className="px-1"
                          onClick={() => setSourceIds(sources.map(source => source.id))}>
                          Select all
                        </Button>
                      )}
                      {sources.length > 100 && !sourceIds.length && (
                        <Button type="button" size="sm" variant="link" className="px-1"
                          onClick={() => setSourceIds(sources.slice(0, 100).map(source => source.id))}>
                          Select first 100
                        </Button>
                      )}
                    </div>
                    <div className="ai-materials">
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
                    <FieldLabel htmlFor="ai-topic">Topic or chapter</FieldLabel>
                    <Input
                      id="ai-topic"
                      maxLength={500}
                      value={topic}
                      onChange={(e) => {
                        setTopic(e.target.value)
                        setError('')
                      }}
                      placeholder="What should the questions cover?"
                    />
                  </Field>
                  <div className="grid items-start gap-3 min-[370px]:grid-cols-[minmax(0,1fr)_minmax(7rem,0.55fr)]">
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
                      <FieldLabel htmlFor="ai-count">Count<span className="sr-only"> (1 to {remaining})</span></FieldLabel>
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
                    <FieldLabel htmlFor="ai-guidance">Instructions</FieldLabel>
                    <Textarea
                      id="ai-guidance"
                      rows={2}
                      maxLength={500}
                      className="max-h-32 resize-y"
                      placeholder="e.g. Start easy and increase the difficulty."
                      value={guidance}
                      onChange={(e) => {
                        setGuidance(e.target.value)
                        setError('')
                      }}
                    />
                  </Field>
                  <div className="space-y-1 border-t pt-3 text-xs leading-5 text-muted-foreground">
                    <p>
                      Remove personal details. Provider fees may apply.
                      {total > 10 && ' This uses ' + Math.ceil(total / 10) + ' requests.'}
                    </p>
                    <details>
                      <summary className="ai-sharing w-fit cursor-pointer rounded-sm py-1 font-medium text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring">
                        <ShieldCheckIcon aria-hidden size={16} /> What gets shared? <DisclosureCaret size={13} />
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
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-medium tabular-nums">{chosen.length} of {items.length} selected</p>
                    <div className="flex flex-wrap gap-2">
                      {chosen.length > 0 && (
                        <Button type="button" variant="link" size="sm" onClick={() => setChosen([])}>Clear selection</Button>
                      )}
                      {chosen.length < items.length && (
                        <Button type="button" variant="link" size="sm" onClick={() => setChosen(items)}>Select all</Button>
                      )}
                    </div>
                  </div>
                  {chosen.length > remaining && (
                    <Notice error>Choose at most {remaining} questions.</Notice>
                  )}
                  <div className="grid gap-3">
                    {items.map((text, i) => {
                      const question = readQuestion(text)
                      return (
                        <div
                          key={text}
                          style={{ animationDelay: Math.min(Math.max(i - batchStart, 0), 4) * 30 + 'ms' }}
                          className="ai-suggestion cp-question-reveal min-w-0 rounded-lg border p-4 [&>[data-slot=field]]:items-start [&_[role=checkbox]]:mt-0.5"
                        >
                          <CheckOption
                            checked={chosen.includes(text)}
                            onChange={(yes) =>
                              setChosen((old) => (yes ? [...old, text] : old.filter((t) => t !== text)))
                            }
                          >
                            <span className="grid w-full min-w-0 gap-2 text-sm leading-relaxed wrap-anywhere">
                              <span className="text-xs font-medium text-muted-foreground">
                                <span className="sr-only">Include </span>Question {i + 1}
                              </span>
                              <span className="whitespace-pre-wrap font-semibold">{question.text}</span>
                              {question.options && (
                                <span className="grid gap-2 pt-1 font-normal">
                                  {question.options.map((option, index) => (
                                    <span key={optionLabels[index]} className="flex gap-2">
                                      <span className="ai-option-letter">{optionLabels[index]}</span>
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
              {busy && items.length < total && (
                <div aria-hidden="true" className="ai-pending grid gap-3">
                  {Array.from({ length: Math.min(2, total - items.length) }, (_, i) => (
                    <div key={items.length + i} className="flex items-start gap-3 rounded-lg border p-4">
                      <Skeleton className="size-4 shrink-0" />
                      <div className="grid flex-1 gap-3">
                        <Skeleton className="h-3 w-20" />
                        <Skeleton className="h-4 w-11/12" />
                        <Skeleton className="h-4 w-2/3" />
                        {kind === 'mcq' && [56, 70, 48, 62].map(width => (
                          <div key={width} className="flex items-center gap-2">
                            <Skeleton className="size-5" />
                            <Skeleton className="h-3" style={{ width: width + '%' }} />
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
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
              <div className="ai-generation-footer">
                {busy ? (
                  <>
                    <p role="status" className="dot-row">
                      Generating · {items.length} of {total} ready
                      <Dot pose="think" compact />
                    </p>
                    <Progress aria-label="Questions generated" value={items.length} max={total} />
                    <Button ref={stopButton} type="button" variant="outline" onClick={stop}>
                      Stop generation
                    </Button>
                  </>
                ) : (
                  <div className="ai-generation-actions">
                    {!items.length && (
                      <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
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
                        disabled={loading || Boolean(failure) || !sourceIds.length || !subjectId || name !== subject || !model || reading || !total}
                        onClick={() => void generate()}
                      >
                        <SparkleIcon aria-hidden size={17} />
                        {items.length ? 'Continue generating' : 'Generate'}
                      </Button>
                    )}
                    {!!items.length && (
                      <Button
                        type="button"
                        disabled={name !== subject || !chosen.length || chosen.length > remaining}
                        onClick={(event) => {
                          const feedback = feedbackForAction(event.currentTarget)
                          onAdd(
                            name,
                            items.filter((q) => chosen.includes(q)),
                          )
                          toast.success('Selected questions added. Review them before assigning.')
                          feedback('success')
                          clear()
                          setOpen(false)
                        }}
                      >
                        <PlusIcon aria-hidden size={17} />
                        {chosen.length ? `Add ${chosen.length} ${chosen.length === 1 ? 'question' : 'questions'}` : 'Add questions'}
                      </Button>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
