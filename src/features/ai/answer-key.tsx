import { LockSimpleIcon } from '@phosphor-icons/react/dist/csr/LockSimple'
import { DisclosureCaret } from '../../components/disclosure-caret'
import { useEffect, useId, useRef, useState } from 'react'
import { z } from 'zod'
import { SparkleIcon } from '@phosphor-icons/react/dist/csr/Sparkle'
import { CircleNotchIcon } from '@phosphor-icons/react/dist/csr/CircleNotch'
import type { Backend } from '../../data/backend'
import { Button } from '../../components/ui/button'
import { Skeleton } from '../../components/ui/skeleton'
import { SelectField } from '../../components/classroom'
import { invoke, names, provider, readGenerationStatus, type Provider } from './api'
import { ProviderLogo } from './provider-logo'
import './answer-key.css'

export function AnswerKey({ client, questions }: { client: Backend; questions: string[] }) {
  const headingId = useId()
  const generateButton = useRef<HTMLButtonElement>(null)
  const [choices, setChoices] = useState<Provider[]>([])
  const [model, setModel] = useState<Provider>()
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
      setModel(previous => previous && result.providers.includes(previous) ? previous : result.providers[0])
      if (!result.providers.length) setError('Connect a provider in AI settings.')
    }).catch(cause => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Could not load providers.')
    }).finally(() => {
      if (!controller.signal.aborted) setChecking(false)
    })
    return () => controller.abort()
  }, [client, attempt])
  useEffect(() => () => active.current?.abort(), [])

  async function run() {
    if (active.current || !model || checking) return
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
    setError('')
    try {
      for (let i = answers.length; i < questions.length; i += 5) {
        const batch = questions.slice(i, i + 5)
        const result = await invoke(client, 'generate-questions',
          { action: 'answers', provider: model, questions: batch },
          z.object({ answers: z.array(z.string().min(1)).length(batch.length) }), controller.signal)
        if (controller.signal.aborted) return
        if (i + batch.length === questions.length && generateButton.current === document.activeElement) {
          const heading = document.getElementById(headingId)
          if (heading && !heading.closest('[hidden], [inert]')) heading.focus({ preventScroll: true })
        }
        setAnswers(previous => [...previous, ...result.answers])
      }
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Try again.')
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
        <span className="answer-key-private"><LockSimpleIcon size={14} aria-hidden />Teacher only</span>
      </header>
      <div className="answer-key-panel">
        {checking ? (
          <div className="answer-key-controls answer-key-checking" aria-busy="true">
            <span role="status" className="sr-only">Loading AI providers</span>
            <div aria-hidden="true"><Skeleton className="h-11 w-full" /></div>
            <div aria-hidden="true"><Skeleton className="h-11 w-full" /></div>
          </div>
        ) : model && answers.length === questions.length ? (
          <p className="answer-key-source"><ProviderLogo id={model} size={18} />{names[model]}</p>
        ) : model && (
          <div className="answer-key-controls">
            <SelectField label="AI provider" hideLabel options={choices.map(id => ({ id, name: names[id], icon: <ProviderLogo id={id} size={20} /> }))}
              value={model} isDisabled={busy || !!answers.length} onChange={id => setModel(provider.parse(id))} />
            {answers.length < questions.length && (
              <Button ref={generateButton} type="button" variant={busy ? 'outline' : 'default'} onClick={busy ? () => active.current?.abort() : run}>
                {busy ? <CircleNotchIcon aria-hidden className="motion-safe:animate-spin" /> : <SparkleIcon aria-hidden />}
                {busy ? 'Stop generation' : answers.length ? 'Continue generating' : 'Generate answers'}
              </Button>
            )}
          </div>
        )}
        <div className="answer-key-caption">
          <p>Review before marking.</p>
          <details className="answer-key-disclosure">
            <summary>Data and fees <DisclosureCaret size={12} /></summary>
            <p>{model ? `Question text and choices are sent to ${names[model]}. ` : ''}Remove personal details. Provider fees may apply. Suggestions are private and cleared when you leave this page.</p>
          </details>
        </div>
        {error && <div className="answer-key-error" role="alert">
          <p>{error} <a className="underline underline-offset-2" href="#/providers">AI settings</a></p>
          {!model && !checking && <Button type="button" variant="outline" onClick={() => setAttempt(value => value + 1)}>Retry</Button>}
        </div>}
        <span role="status" className="sr-only">{answers.length === questions.length ? 'Answer key ready' : ''}</span>
        {busy && <p role="status" className="answer-key-status">Generating answers <span>{answers.length} / {questions.length}</span></p>}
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
