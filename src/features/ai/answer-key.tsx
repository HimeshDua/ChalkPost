import { useEffect, useRef, useState } from 'react'
import { z } from 'zod'
import type { Backend } from '../../data/backend'
import { Button } from '../../components/ui/button'
import { SelectField } from '../../components/classroom'
import { invoke, names, provider, readGenerationStatus, type Provider } from './api'
import { ProviderLogo } from './provider-logo'

export function AnswerKey({ client, questions }: { client: Backend; questions: string[] }) {
  const [choices, setChoices] = useState<Provider[]>([])
  const [model, setModel] = useState<Provider>()
  const [answers, setAnswers] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [])

  async function run() {
    if (active.current) return
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
    setError('')
    try {
      if (!model) {
        const result = await readGenerationStatus(client, controller.signal)
        if (controller.signal.aborted) return
        setChoices(result.providers)
        setModel(result.providers[0])
        if (!result.providers.length) setError('Connect a provider in AI settings first.')
        return
      }
      for (let i = answers.length; i < questions.length; i += 5) {
        const batch = questions.slice(i, i + 5)
        const result = await invoke(client, 'generate-questions',
          { action: 'answers', provider: model, questions: batch },
          z.object({ answers: z.array(z.string().min(1)).length(batch.length) }), controller.signal)
        if (controller.signal.aborted) return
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
    <details className="min-w-0 rounded-lg border bg-card p-3 print:hidden">
      <summary className="cursor-pointer text-sm font-semibold">Teacher answer key</summary>
      <div className="mt-3 grid gap-3 text-sm">
        <p className="text-muted-foreground">Only you see these suggestions. Check them before marking. They disappear when you leave this page.</p>
        {model && answers.length < questions.length && <>
          <SelectField label="AI provider" options={choices.map(id => ({ id, name: names[id] }))}
            value={model} isDisabled={busy || !!answers.length} onChange={id => setModel(provider.parse(id))} />
          <p className="text-muted-foreground">Sends question text and choices to {names[model]}. Remove personal details first. Fees may apply.</p>
        </>}
        {answers.length > 0 && <ol className="grid divide-y">
          {answers.map((answer, i) => <li key={i} className="py-2 whitespace-pre-wrap wrap-anywhere"><strong>Q{i + 1} </strong>{answer}</li>)}
        </ol>}
        {error && <p role="alert" className="text-destructive">{error} <a className="underline" href="#/providers">AI settings</a></p>}
        {busy && <p role="status">{model ? answers.length + ' of ' + questions.length + ' answers ready' : 'Checking providers…'}</p>}
        {busy ? <Button type="button" variant="outline" onClick={() => active.current?.abort()}>Stop</Button>
          : answers.length < questions.length && <Button type="button" variant="outline" onClick={run}>
            {model && <ProviderLogo id={model} size={18} />}
            {!model ? 'Choose provider' : answers.length ? 'Continue generating' : 'Generate answer key'}
          </Button>}
      </div>
    </details>
  )
}
