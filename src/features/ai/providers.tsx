import { Menu } from '@base-ui/react/menu'
import { CaretDownIcon } from '@phosphor-icons/react/dist/csr/CaretDown'
import { DotsThreeIcon } from '@phosphor-icons/react/dist/csr/DotsThree'
import { KeyIcon } from '@phosphor-icons/react/dist/csr/Key'
import { TrashIcon } from '@phosphor-icons/react/dist/csr/Trash'
import { Chip } from '../../components/ui/chip'
import { keyMatchesProvider } from '../../../supabase/functions/_shared/provider-key-format.ts'
import { ProviderLogo } from './provider-logo'
import { useWorkspaceToast } from '../../components/workspace-notifications'
import { useEffect, useRef, useState } from 'react'
import { useOnReturn } from '../../hooks/use-on-return'
import { feedbackForAction } from '../../lib/haptics'
import { LoadingRegion, LoadingRows } from '../../components/loading-layout'
import { PageState } from '../../components/page-state'
import type { Backend } from '../../data/backend'
import { PageHeader, Notice, SelectField } from '../../components/classroom'
import { Card, CardFooter } from '../../components/ui/card'
import { Button } from '../../components/ui/button'
import { Plus } from '../../components/icons'
import { Input } from '../../components/ui/input'
import { Field, FieldError, FieldGroup, FieldLabel } from '../../components/ui/field'
import { invoke, names, provider, settings, type Provider } from './api'
import { z } from 'zod'
import './providers.css'
import {
  modelInfoSchema,
  modelOptions,
  preferredModel,
  tokenLimit,
  type ModelInfo,
} from './model-options'

const keyFormat = z
  .string()
  .trim()
  .regex(/^[!-~]{12,1024}$/, 'Enter a complete API key with 12–1,024 characters and no spaces.')
const catalog = settings.extend({
  models: z.array(z.string().min(1)).min(1),
  modelInfo: z.array(modelInfoSchema).default([]),
})
type ActionFeedback = ReturnType<typeof feedbackForAction>
type Catalog = Pick<z.infer<typeof catalog>, 'models' | 'modelInfo'>
type KeyAction = { action: 'save'; key?: string; model: string } | { action: 'remove' }
const links = {
  gemini: 'https://aistudio.google.com/apikey',
  groq: 'https://console.groq.com/keys',
  grok: 'https://console.x.ai/',
  openai: 'https://platform.openai.com/api-keys',
}

export function Providers({ client }: { client: Backend }) {
  const toast = useWorkspaceToast()
  const [state, setState] = useState<z.infer<typeof settings>>()
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [attempt, retry] = useState(0)
  const active = useRef<AbortController | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    active.current = controller
    setLoading(true)
    setError('')
    invoke(client, 'teacher-providers', { action: 'status' }, settings, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setState(data)
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('Could not update AI settings. Check your connection and try again.')
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [client, attempt])
  useOnReturn(() => {
    if (!busy && !loading) retry((value) => value + 1)
  })
  async function update(id: Provider, action: KeyAction, feedback: ActionFeedback) {
    if (busy) return
    setBusy(true)
    const signal = active.current?.signal
    try {
      const response = await invoke(
        client,
        'teacher-providers',
        { provider: id, ...action },
        settings.extend({ verified: provider.optional() }),
        signal,
      )
      if (signal?.aborted) return
      if (action.action === 'save' && response.verified !== id)
        throw new Error(
          'Could not confirm verification. Reopen AI settings and test the connection.',
        )
      setState(response)
      toast.success(
        names[id] + (action.action === 'remove' ? ' key removed.' : ' model verified and saved.'),
        { id: 'provider-save-error' },
      )
      feedback('success')
    } finally {
      if (!signal?.aborted) setBusy(false)
    }
  }
  async function models(id: Provider, key?: string) {
    setBusy(true)
    const signal = active.current?.signal
    try {
      const response = await invoke(
        client,
        'teacher-providers',
        { action: 'models', provider: id, ...(key ? { key } : {}) },
        catalog,
        signal,
      )
      if (signal?.aborted) throw new Error('The request was cancelled.')
      return { models: response.models, modelInfo: response.modelInfo }
    } finally {
      if (!signal?.aborted) setBusy(false)
    }
  }
  if (!state && error) {
    return (
      <PageState
        title="Could not load AI settings"
        description="Check your connection, then try again to see your saved providers and models."
        action={<Button disabled={loading} onClick={() => retry((value) => value + 1)}>Try again</Button>}
      />
    )
  }
  return (
    <div className="ai-settings min-w-0">
      <PageHeader
        title="AI settings"
        description="Choose a provider and model for question generation."
      />
      {error && (
        <Notice error>
          {error}
          <Button variant="outline" disabled={loading} onClick={() => retry((x) => x + 1)}>
            Try again
          </Button>
        </Notice>
      )}
      {!state && !error && (
        <LoadingRegion label="Loading AI settings">
          <Card className="gap-0 px-4 py-0"><LoadingRows count={4} avatar /></Card>
        </LoadingRegion>
      )}
      {state && loading && <p role="status" className="mb-3 text-sm text-muted-foreground">Updating AI settings…</p>}
      {state && (
        <Card className="gap-0 py-0">
          <div className="divide-y">
            {provider.options.map((id) => (
              <ProviderRow
                key={id}
                id={id}
                own={state.personal.includes(id)}
                shared={state.shared.includes(id)}
                selected={state.selected[id]}
                busy={busy || loading}
                update={update}
                loadModels={models}
              />
            ))}
          </div>
          <CardFooter className="block px-4 py-3 text-xs leading-5 text-muted-foreground">
            <p>Keys are encrypted and can’t be viewed after saving.</p>
          </CardFooter>
        </Card>
      )}
    </div>
  )
}

function ProviderRow({
  id,
  own,
  shared,
  selected,
  busy,
  update,
  loadModels,
}: {
  id: Provider
  own: boolean
  shared: boolean
  selected?: string
  busy: boolean
  update: (id: Provider, action: KeyAction, feedback: ActionFeedback) => Promise<void>
  loadModels: (id: Provider, key?: string) => Promise<Catalog>
}) {
  const [mode, setMode] = useState<'edit' | 'models' | 'remove'>()
  const [apiKey, setApiKey] = useState('')
  const [keyError, setKeyError] = useState('')
  const [error, setError] = useState('')
  const [visible, setVisible] = useState(false)
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(false)
  const [models, setModels] = useState<string[]>([])
  const [model, setModel] = useState('')
  const [modelInfo, setModelInfo] = useState<ModelInfo[]>([])
  const selectedInfo = modelInfo.find((item) => item.id === model)
  const [verified, setVerified] = useState(false)
  const request = useRef(0)
  const mounted = useRef(true)
  const trigger = useRef<HTMLButtonElement>(null)
  const section = useRef<HTMLElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const restoreFocus = useRef(false)
  const returnLabel = useRef('')
  const keySchema = keyFormat.refine((key) => keyMatchesProvider(id, key), {
    message: 'This looks like a key for a different provider. Enter a ' + names[id] + ' key.',
  })
  const inputId = 'key-' + id
  const status = own ? 'Personal key' : shared ? 'School key' : ''
  const manageLabel = 'Manage ' + names[id] + ' API key'
  function manageKey(next: 'edit' | 'remove') {
    returnLabel.current = manageLabel
    setError('')
    setMode(next)
  }
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      request.current++
    }
  }, [])
  useEffect(() => {
    if (!mode && restoreFocus.current && !busy) {
      const previous = Array.from(
        section.current?.querySelectorAll<HTMLButtonElement>('button') ?? [],
      ).find((button) => button.getAttribute('aria-label') === returnLabel.current)
      ;(previous ?? trigger.current)?.focus()
      restoreFocus.current = false
    }
  }, [mode, busy])
  useEffect(() => {
    if (models.length)
      section.current?.querySelector<HTMLButtonElement>('[data-slot=select-trigger]')?.focus()
  }, [models])
  function close() {
    request.current++
    restoreFocus.current = true
    setVisible(false)
    setMode(undefined)
    setApiKey('')
    setModels([])
    setModelInfo([])
    setModel('')
    setKeyError('')
    setError('')
  }
  async function discover(
    feedback: ActionFeedback,
    { candidate, confirmLoaded = false }: { candidate?: string; confirmLoaded?: boolean } = {},
  ) {
    if (busy) return
    const version = ++request.current
    setLoading(true)
    setError('')
    setVerified(false)
    setVisible(false)
    try {
      const available = await loadModels(id, candidate)
      if (!mounted.current || version !== request.current) return
      setModels(available.models)
      setModelInfo(available.modelInfo)
      setModel(preferredModel(available.models, available.modelInfo, model, selected))
      setVerified(!candidate)
      if (confirmLoaded) feedback('success')
    } catch (cause) {
      if (mounted.current && version === request.current) {
        setError(cause instanceof Error ? cause.message : 'Could not load models. Try again.')
        feedback('error')
      }
    } finally {
      if (mounted.current && version === request.current) setLoading(false)
    }
  }
  async function submit(action: KeyAction, feedback: ActionFeedback) {
    if (busy) return
    setSaving(true)
    setError('')
    try {
      await update(id, action, feedback)
      if (!mounted.current) return
      setVerified(action.action !== 'remove')
      close()
    } catch (cause) {
      if (!mounted.current) return
      setVerified(false)
      setVisible(false)
      setError(
        cause instanceof Error ? cause.message : 'Could not contact the provider. Try again.',
      )
      feedback('error')
    } finally {
      if (mounted.current) setSaving(false)
    }
  }
  function discoverKey(feedback: ActionFeedback) {
    const parsed = keySchema.safeParse(apiKey)
    if (!parsed.success) {
      setKeyError(parsed.error.issues[0].message)
      feedback('error')
      input.current?.focus()
      return
    }
    void discover(feedback, { candidate: parsed.data, confirmLoaded: true })
  }
  return (
    <section
      ref={section}
      aria-labelledby={id + '-title'}
      className="ai-provider min-w-0 px-3 py-3 sm:px-4"
      onKeyDown={(event) => {
        if (mode && !busy && event.key === 'Escape' && !event.nativeEvent.isComposing) close()
      }}
    >
      <div
        className={
          'grid min-w-0 grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-2 ' +
          (!mode && status ? 'sm:grid-cols-[2rem_minmax(0,1fr)_minmax(0,42%)_auto]' : '')
        }
      >
        <span className="grid size-8 place-items-center">
          <ProviderLogo id={id} />
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h2 id={id + '-title'} className="text-sm font-semibold">
              {names[id]}
            </h2>
            {status && verified && <Chip label="Connected" tone="success" />}
          </div>
          {status && <p className="text-xs leading-5 text-muted-foreground">{status}</p>}
        </div>
        {!mode && !status && (
          <Button
            ref={trigger}
            size="sm"
            variant="outline"
            disabled={busy}
            aria-label={'Add key for ' + names[id]}
            onClick={() => manageKey('edit')}
          >
            <Plus data-icon="inline-start" /> Add key
          </Button>
        )}
        {!mode && status && (
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-provider-model
              className="col-span-full row-start-2 min-w-0 justify-between sm:col-span-1 sm:col-start-3 sm:row-start-1 sm:mr-1 sm:max-w-full sm:justify-self-end"
              disabled={busy}
              aria-label={'Choose model for ' + names[id]}
              aria-description={selected ? 'Current model: ' + selected : undefined}
              title={selected || 'Choose model'}
              onClick={(event) => {
                returnLabel.current = event.currentTarget.getAttribute('aria-label') ?? ''
                setMode('models')
                void discover(feedbackForAction(section.current))
              }}
            >
              <span className="truncate">{selected || 'Choose model'}</span>
              <CaretDownIcon aria-hidden="true" />
            </Button>
            <Menu.Root>
              <Menu.Trigger
                render={
                  <Button
                    ref={trigger}
                    variant="ghost"
                    size="icon"
                    className="col-start-3 row-start-1 sm:col-start-4"
                  />
                }
                aria-label={manageLabel}
                title={manageLabel}
                disabled={busy}
              >
                <DotsThreeIcon weight="bold" className="size-5" aria-hidden="true" />
              </Menu.Trigger>
              <Menu.Portal>
                <Menu.Positioner align="end" sideOffset={6} className="z-50">
                  <Menu.Popup
                    aria-label={manageLabel}
                    className="min-w-40 rounded-md border bg-popover p-1 text-sm text-popover-foreground shadow-md"
                  >
                    <Menu.Item
                      className="flex min-h-9 cursor-pointer items-center gap-2 rounded-sm px-3 outline-none data-highlighted:bg-muted [@media(pointer:coarse)]:min-h-11"
                      onClick={() => manageKey('edit')}
                    >
                      <KeyIcon aria-hidden="true" />
                      {own ? 'Replace key' : 'Add personal key'}
                    </Menu.Item>
                    {own && (
                      <Menu.Item
                        className="flex min-h-9 cursor-pointer items-center gap-2 rounded-sm px-3 text-destructive outline-none data-highlighted:bg-destructive/10 [@media(pointer:coarse)]:min-h-11"
                        onClick={() => manageKey('remove')}
                      >
                        <TrashIcon aria-hidden="true" />
                        Remove key
                      </Menu.Item>
                    )}
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            </Menu.Root>
          </>
        )}
      </div>
      {!mode && error && (
        <div className="mt-3">
          <Notice error>{error}</Notice>
        </div>
      )}
      {mode && (
        <form
          noValidate
          className="mt-3 min-w-0 sm:pl-[42px]"
          onSubmit={(event) => {
            event.preventDefault()
            if (busy) return
            const feedback = feedbackForAction(section.current)
            if (mode === 'remove') {
              void submit({ action: 'remove' }, feedback)
              return
            }
            if (!models.length) {
              if (mode === 'edit') discoverKey(feedback)
              else void discover(feedback, { confirmLoaded: true })
              return
            }
            if (!model || !models.includes(model)) {
              setError('Choose an available model.')
              feedback('error')
              return
            }
            void submit({
              action: 'save',
              model,
              ...(mode === 'edit' ? { key: apiKey.trim() } : {}),
            }, feedback)
          }}
        >
          <FieldGroup>
            {mode === 'edit' && (
              <Field data-invalid={Boolean(keyError)} data-disabled={busy}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <FieldLabel htmlFor={inputId}>{own ? 'New API key' : 'API key'}</FieldLabel>
                  <a
                    href={links[id]}
                    target="_blank"
                    rel="noreferrer"
                    className="text-link underline underline-offset-4"
                  >
                    Get API key
                    <span className="sr-only"> for {names[id]} (opens in a new tab)</span> ↗
                  </a>
                </div>
                <div className="relative">
                  <Input
                    ref={input}
                    className="pr-16"
                    autoFocus
                    id={inputId}
                    name="key"
                    value={apiKey}
                    type={visible ? 'text' : 'password'}
                    placeholder="Paste your API key"
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    required
                    aria-invalid={Boolean(keyError)}
                    aria-describedby={
                      inputId + '-hint' + (keyError ? ' ' + inputId + '-error' : '')
                    }
                    onChange={(event) => {
                      request.current++
                      setApiKey(event.target.value)
                      setModels([])
                      setModel('')
                      setVerified(false)
                      setError('')
                      setKeyError(
                        keySchema.safeParse(event.target.value).error?.issues[0]?.message ?? '',
                      )
                    }}
                    disabled={busy}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="absolute right-1 top-1/2 -translate-y-1/2"
                    disabled={busy}
                    onClick={() => setVisible((value) => !value)}
                  >
                    {visible ? 'Hide' : 'Show'}
                  </Button>
                </div>
                <FieldError id={inputId + '-error'}>{keyError}</FieldError>
                <p id={inputId + '-hint'} className="text-xs leading-5 text-muted-foreground">
                  {own
                    ? 'Your current key stays in place until the new key and model are saved. '
                    : shared
                      ? 'Your key will take priority over the school key. '
                      : ''}
                  Connect to load the models available to this key.
                  {id === 'grok' && ' Use an xAI key here. Groq keys won’t work.'}
                  {id === 'openai' && ' OpenAI bills API usage separately from ChatGPT subscriptions.'}
                </p>
              </Field>
            )}
            {mode === 'remove' ? (
              <p className="leading-relaxed">
                Remove your {names[id]} key from ChalkPost?{' '}
                {shared
                  ? 'The school key will be used instead.'
                  : 'You will need another key to generate questions with this provider.'}{' '}
                The key stays active with the provider.
              </p>
            ) : (
              <>
                {loading && (
                  <p className="text-sm text-muted-foreground" role="status">
                    Connecting and loading available models…
                  </p>
                )}
                {models.length > 0 && (
                  <>
                    {mode === 'models' && selected && !models.includes(selected) && (
                      <p className="text-sm text-muted-foreground">
                        Your saved model is no longer listed for this key. Choose a replacement.
                      </p>
                    )}
                    <SelectField
                      label="Model"
                      options={modelOptions(models, modelInfo)}
                      value={model}
                      onChange={(value) => {
                        setModel(value)
                        setError('')
                      }}
                      isDisabled={busy}
                    />
                    {selectedInfo && (
                      <div
                        className="grid gap-1 text-xs leading-5 text-muted-foreground"
                        role="status"
                      >
                        <p>
                          {selectedInfo.estimated ? 'Conservative limits' : 'Model limits'} ·{' '}
                          {tokenLimit(selectedInfo.context)} context tokens · up to{' '}
                          {tokenLimit(selectedInfo.output)} output tokens
                        </p>
                        <p>
                          {selectedInfo.context < 16_000
                            ? 'Small context. Only short excerpts fit. A recommended model works better with several sources.'
                            : selectedInfo.recommended
                              ? 'Recommended for generating classroom questions.'
                              : 'ChalkPost adjusts the material and output to fit this model.'}
                        </p>
                      </div>
                    )}
                    <p className="text-xs leading-5 text-muted-foreground">
                      Listing models sends no classroom materials. Generation may use paid quota.
                    </p>
                  </>
                )}
              </>
            )}
            {error && <Notice error>{error}</Notice>}
            <div className="ai-provider-actions flex flex-wrap justify-end gap-2">
              <Button
                autoFocus={mode === 'remove'}
                type="button"
                variant="outline"
                disabled={busy}
                onClick={close}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant={mode === 'remove' ? 'destructive' : 'default'}
                disabled={busy || (models.length > 0 && !model)}
                aria-busy={saving || loading}
              >
                {mode === 'remove'
                  ? saving
                    ? 'Removing…'
                    : 'Remove key'
                  : loading
                    ? 'Connecting…'
                    : saving
                      ? 'Saving…'
                      : models.length
                        ? 'Save model'
                        : mode === 'edit'
                          ? 'Connect and load models'
                          : 'Retry connection'}
              </Button>
            </div>
          </FieldGroup>
        </form>
      )}
    </section>
  )
}
