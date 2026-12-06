import { LockSimpleIcon } from '@phosphor-icons/react/dist/csr/LockSimple'
import { InfoIcon } from '@phosphor-icons/react/dist/csr/Info'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '../../components/ui/dialog'
import { readAnswerKey, writeAnswerKey } from './answer-key-store'
import { useEffect, useId, useRef, useState } from 'react'
import { z } from 'zod'
import { SparkleIcon } from '@phosphor-icons/react/dist/csr/Sparkle'
import { CircleNotchIcon } from '@phosphor-icons/react/dist/csr/CircleNotch'
import type { Backend } from '../../data/backend'
import { Button } from '../../components/ui/button'
import { Skeleton } from '../../components/ui/skeleton'
import { SelectField } from '../../components/classroom'
import { feedbackForAction } from '../../lib/haptics'
import { invoke, names, provider, readGenerationStatus, type Provider } from './api'
import { ProviderLogo } from './provider-logo'
import './answer-key.css'

export function AnswerKey({ client, testId, questions: initialQuestions }: { client: Backend; testId: string; questions: string[] }) {
  // The parent remounts this editor when the test or its questions change.
  const [questions] = useState(initialQuestions)
  const [restoring, setRestoring] = useState(true)
  const [restoreError, setRestoreError] = useState('')
  const [savedProvider, setSavedProvider] = useState<Provider>()
  const [pendingSave, setPendingSave] = useState<{ answers: string[]; provider: Provider }>()
  const [checked, setChecked] = useState(0)
  const headingId = useId()
  const [choices, setChoices] = useState<Provider[]>([])
  const [preference, setModel] = useState<Provider>()
  const model = [preference, savedProvider, choices[0]].find(id => id && choices.includes(id))
  const [answers, setAnswers] = useState<string[]>([])
  const [checking, setChecking] = useState(true)
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const active = useRef<AbortController | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    setChecking(true)
    setError('')
    void readGenerationStatus(client, controller.signal).then(result => {
      if (controller.signal.aborted) return
      setChoices(result.providers)
      if (!result.providers.length) setError('Connect a provider in AI settings.')
    }).catch(cause => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Could not load providers.')
    }).finally(() => {
      if (!controller.signal.aborted) setChecking(false)
    })
    return () => controller.abort()
  }, [client, attempt])
  useEffect(() => {
    const controller = new AbortController()
    setRestoring(true)
    setRestoreError('')
    void readAnswerKey(client, testId, questions, controller.signal).then(saved => {
      if (controller.signal.aborted) return
      setAnswers(saved?.answers ?? [])
      setSavedProvider(saved?.provider)
    }).catch(cause => {
      if (controller.signal.aborted) return
      setRestoreError(cause?.code === 'PGRST202' ? 'Answer key storage is not set up on this server.' : 'Could not reach the saved answer key.')
    }).finally(() => {
      if (!controller.signal.aborted) setRestoring(false)
    })
    return () => controller.abort()
  }, [client, testId, questions, attempt])
  useEffect(() => () => active.current?.abort(), [])

  const complete = answers.length > 0 && answers.length === questions.length
  const selected = !complete && answers.length ? savedProvider : model
  const available = selected && choices.includes(selected)

  async function run(origin: HTMLButtonElement) {
    if (active.current || restoring || restoreError || (!pendingSave && (!selected || !available || checking))) return
    const feedback = feedbackForAction(origin)
    const controller = new AbortController()
    active.current = controller
    const signal = controller.signal
    setBusy(true)
    setChecked(0)
    setError('')
    let expected = answers
    async function persist(next: string[], engine: Provider) {
      try {
        await writeAnswerKey(client, testId, questions, next, engine, signal, expected)
      } catch (cause) {
        if (!signal.aborted && typeof cause === 'object' && cause !== null && 'code' in cause && cause.code === '40001') {
          setPendingSave(undefined)
          setRestoreError('The saved key changed. Reload it before continuing.')
          throw cause
        }
        if (!signal.aborted) setPendingSave({ answers: next, provider: engine })
        throw cause
      }
      if (!signal.aborted) {
        expected = next
        setAnswers(next)
        setSavedProvider(engine)
        setPendingSave(undefined)
      }
    }
    try {
      if (pendingSave) {
        await persist(pendingSave.answers, pendingSave.provider)
        if (!signal.aborted) feedback('success')
        return
      }
      if (!selected) return
      const next = complete ? [] : [...answers]
      while (next.length < questions.length) {
        const i = next.length
        const batch = questions.slice(i, i + 5)
        const payload = () => ({ action: 'answers', provider: selected, questions: batch,
          ...(complete ? { priorAnswers: answers.slice(i, i + batch.length) } : {}) })
        while (batch.length > 1 && new TextEncoder().encode(JSON.stringify(payload())).length > 65_536) batch.pop()
        const result = await invoke(client, 'generate-questions', payload(),
          z.object({ answers: z.array(z.string().min(1)).length(batch.length) }), signal)
        if (signal.aborted) return
        next.push(...result.answers)
        setChecked(next.length)
        // Keep the previous complete key until every rechecked answer is ready.
        if (!complete || next.length === questions.length) await persist([...next], selected)
        if (signal.aborted) return
      }
      if (!signal.aborted) feedback('success')
    } catch (cause) {
      if (!signal.aborted) {
        setError(cause instanceof Error ? cause.message : 'Could not save the answer key. Try again.')
        feedback('error')
      }
    } finally {
      active.current = null
      setBusy(false)
    }
  }

  if (!questions.length) return null
  return (
    <section className="answer-key print:hidden" aria-labelledby={headingId}>
      <header className="answer-key-heading">
        <div className="answer-key-title">
          <h2 id={headingId} tabIndex={-1}>Answer key</h2>
          <span>{questions.length} {questions.length === 1 ? 'question' : 'questions'}</span>
        </div>
        {answers.length > 0 && savedProvider && (
          <span className="answer-key-source">
            <ProviderLogo id={savedProvider} size={16} />
            Saved with {names[savedProvider]}
          </span>
        )}
        <div className="answer-key-private"><LockSimpleIcon size={14} aria-hidden />Teacher only
          <Dialog>
            <DialogTrigger className="answer-key-info" aria-label="AI data and fees"><InfoIcon size={18} aria-hidden /></DialogTrigger>
            <DialogContent>
              <DialogTitle>AI data and fees</DialogTitle>
              <DialogDescription>Question text and choices go to the selected provider. Rechecking also sends the current answers. Remove personal details before generating. Provider fees may apply.</DialogDescription>
            </DialogContent>
          </Dialog>
        </div>
      </header>
      <div className="answer-key-panel">
        {checking || restoring ? (
            <div className="answer-key-controls" role="status"><span className="sr-only">Loading answer key</span>
              <Skeleton className="h-9 w-40" /><Skeleton className="h-9 w-28" />
            </div>
          ) : !restoreError && <div className="answer-key-controls">
            {!!choices.length && <SelectField label="AI provider" hideLabel
              options={choices.map(id => ({ id, name: names[id], icon: <ProviderLogo id={id} size={16} /> }))}
              value={selected ?? ''} isDisabled={busy || !!pendingSave || (!!answers.length && !complete)}
              onChange={id => setModel(provider.parse(id))} />}
            {!restoreError && (pendingSave || selected) && <Button type="button" size="sm" variant={complete || busy ? 'outline' : 'default'}
              disabled={!pendingSave && !available} onClick={busy ? () => active.current?.abort() : event => run(event.currentTarget)}>
              {busy ? <CircleNotchIcon aria-hidden className="motion-safe:animate-spin" /> : <SparkleIcon aria-hidden />}
              {busy ? 'Stop' : pendingSave ? 'Retry saving' : complete ? 'Recheck with AI' : answers.length ? 'Continue generating' : 'Generate answers'}
            </Button>}
          </div>}
        {restoreError && <div className="answer-key-unavailable">
          <p role="status">{restoreError}</p>
          <Button type="button" variant="outline" size="sm" onClick={() => setAttempt(v => v + 1)}>Try again</Button>
        </div>}
        {!checking && answers.length > 0 && !complete && !available && <p className="text-sm">Reconnect the original provider in AI settings to continue this key.</p>}
        {error && !restoreError && <div className="answer-key-error" role="alert">
          <p>{error} {!pendingSave && <a className="underline underline-offset-2" href="#/providers">AI settings</a>}</p>
          {!model && !checking && <Button type="button" variant="outline" onClick={() => setAttempt(value => value + 1)}>Retry</Button>}
        </div>}
        <span role="status" className="sr-only">{answers.length === questions.length ? 'Answer key ready' : ''}</span>
        {busy && <p role="status" className="answer-key-status">{complete ? 'Rechecking answers' : 'Generating answers'} <span>{complete ? checked : answers.length} / {questions.length}</span></p>}
        {answers.length > 0 && <ol className="answer-key-results">
          {answers.map((answer, i) => <li key={i}>
            <span className="answer-key-number">Q{i + 1}</span>
            <p>{answer}</p>
          </li>)}
        </ol>}
        {busy && answers.length < questions.length && <div aria-hidden="true" className="answer-key-pending">
          {Array.from({ length: Math.min(2, questions.length - answers.length) }, (_, i) => <div key={i}>
            <Skeleton className="h-4 w-6" />
            <div className="grid gap-2.5"><Skeleton className="h-4 w-11/12" /><Skeleton className="h-4 w-2/3" /></div>
          </div>)}
        </div>}
      </div>
    </section>
  )
}
