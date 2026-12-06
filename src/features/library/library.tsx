import { useOnReturn } from '../../hooks/use-on-return'
import { librarySubjects } from '../../domain/subjects'
import { useUnsavedChanges } from '../../hooks/use-unsaved-changes'
import { useWorkspaceToast } from '../../components/workspace-notifications'
import { useCallback, useMemo, useEffect, useRef, useState, type FormEvent } from 'react'
import { errorMessage, type Backend } from '../../data/backend'
import { BookOpen, Check, ChevronRight, Plus, Trash2 } from '../../components/icons'
import { Empty, Notice, PageHeader, SelectField } from '../../components/classroom'
import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/input'
import { Textarea } from '../../components/ui/textarea'
import { Field, FieldLabel, FieldError, FieldDescription } from '../../components/ui/field'
import { Card, CardContent } from '../../components/ui/card'
import { Progress } from '../../components/ui/progress'
import { Skeleton } from '../../components/ui/skeleton'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog'
import { extractFile } from './extract-file'
import {
  chargedBytes,
  checkCapacity,
  formatBytes,
  libraryLimit,
  sourceSchema,
  type SourceKind,
} from './validation'
import './library.css'

type Source = {
  id: string
  subject_id: string
  title: string
  kind: SourceKind
  byte_size: number
  created_at: string
}
const kindNames: Record<SourceKind, string> = {
  pdf: 'PDF',
  text: 'Text',
  notes: 'Notes',
  past_paper: 'Past paper',
  test: 'Test',
}
const kindOptions = Object.entries(kindNames).map(([id, name]) => ({ id, name }))

export function Library({ client }: { client: Backend }) {
  const toast = useWorkspaceToast()
  const [subjects, setSubjects] = useState<ReturnType<typeof librarySubjects> | null>(null)
  const [selected, setSelected] = useState('')
  const [sources, setSources] = useState<Source[]>([])
  const [sourceLoading, setSourceLoading] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [pendingFile, setPendingFile] = useState<File | null>(null)
  const [saving, setSaving] = useState(false)
  const [progress, setProgress] = useState('')
  const [leaveSubject, setLeaveSubject] = useState<string | null>(null)
  const [discard, setDiscard] = useState(false)
  const [composer, setComposer] = useState(false)
  const [editing, setEditing] = useState<Source | null>(null)
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [kind, setKind] = useState<SourceKind>('notes')
  const [originalText, setOriginalText] = useState('')
  const [originalBytes, setOriginalBytes] = useState(0)
  const sourceDirty =
    composer &&
    (title !== (editing?.title ?? '') ||
      content !== originalText ||
      originalBytes !== (editing?.byte_size ?? 0) ||
      kind !== (editing?.kind ?? 'notes'))
  const [touched, touch] = useState({ title: false, content: false })
  const titleError = touched.title
    ? sourceSchema.shape.title.safeParse(title).error?.issues[0]?.message
    : undefined
  const textError = useMemo(
    () =>
      touched.content
        ? sourceSchema.shape.content.safeParse(content).error?.issues[0]?.message
        : undefined,
    [content, touched.content],
  )
  const [formError, setFormError] = useState('')
  const [importNotice, setImportNotice] = useState('')
  const [importError, setImportError] = useState('')
  const [removeError, setRemoveError] = useState('')
  const [opening, setOpening] = useState<string | null>(null)
  const [remove, setRemove] = useState<{
    id: string
    name: string
  } | null>(null)
  const [search, setSearch] = useState('')
  const request = useRef(0)
  const alive = useRef(true)
  const upload = useRef<HTMLInputElement>(null)
  const composerHeading = useRef<HTMLHeadingElement>(null)
  const importController = useRef<AbortController | null>(null)
  const subject = subjects?.find((item) => item.key === selected)
  const draftBytes = useMemo(
    () => chargedBytes(content.trim(), originalBytes),
    [content, originalBytes],
  )
  const available = libraryLimit - (subject?.used_bytes ?? 0) + (editing?.byte_size ?? 0)
  const projectedUsage = libraryLimit - available + draftBytes
  const contentError =
    textError ||
    (draftBytes > available
      ? 'This source exceeds the available space by ' +
        formatBytes(draftBytes - available) +
        '. Shorten it or free up storage.'
      : undefined)
  useUnsavedChanges(sourceDirty)

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      request.current++
      importController.current?.abort()
    }
  }, [])
  const loadSubjects = useCallback(async () => {
    const { data, error: failure } = await client
      .from('subjects')
      .select('id,name,used_bytes')
      .order('name')
      .order('id')
    if (failure) throw failure
    const items = librarySubjects(data ?? [])
    if (alive.current) {
      setSubjects(items)
      setSelected((current) =>
        items.some((item) => item.key === current) ? current : items[0].key,
      )
    }
    return items
  }, [client])
  useEffect(() => {
    loadSubjects().catch((cause) => {
      if (alive.current) setError(errorMessage(cause))
    })
  }, [loadSubjects])

  const loadSources = useCallback(
    async (subjectId: string) => {
      const token = ++request.current
      setSourceLoading(true)
      try {
        const rows: Source[] = []
        for (let from = 0; ; from += 500) {
          const result = await client
            .from('subject_sources')
            .select('id,subject_id,title,kind,byte_size,created_at')
            .eq('subject_id', subjectId)
            .order('created_at', { ascending: false })
            .order('id')
            .range(from, from + 499)
          if (result.error) throw result.error
          rows.push(...result.data)
          if (!alive.current || token !== request.current) return
          if (result.data.length < 500) break
        }
        if (alive.current && token === request.current) setSources(rows)
      } catch (cause) {
        if (alive.current && token === request.current) throw cause
      } finally {
        if (alive.current && token === request.current) setSourceLoading(false)
      }
    },
    [client],
  )
  useEffect(() => {
    setSources([])
    setSearch('')
    setOriginalText('')
    setComposer(false)
    setError('')
  }, [selected])
  useEffect(() => {
    if (!subject?.id) {
      setSourceLoading(false)
      return
    }
    void loadSources(subject.id).catch((cause) => {
      if (alive.current) setError(errorMessage(cause))
    })
    return () => {
      request.current++
    }
  }, [subject, loadSources])

  async function refresh() {
    setError('')
    try {
      await loadSubjects()
    } catch (cause) {
      setError(errorMessage(cause))
    }
  }
  useOnReturn(() => {
    if (!busy) void refresh()
  })

  function resetComposer() {
    toast.dismiss('library-result')
    setImportNotice('')
    setImportError('')
    touch({ title: false, content: false })
    setOriginalText('')
    setEditing(null)
    setTitle('')
    setContent('')
    setKind('notes')
    setOriginalBytes(0)
    setFormError('')
    setComposer(true)
  }
  useEffect(() => {
    if (composer) composerHeading.current?.focus()
  }, [composer])
  async function openSource(source: Source) {
    toast.dismiss('library-result')
    setOpening(source.id)
    setBusy(true)
    setError('')
    try {
      const result = await client
        .from('subject_sources')
        .select('content')
        .eq('id', source.id)
        .single()
      if (result.error) throw result.error
      touch({ title: false, content: false })
      setOriginalText(result.data.content)
      setImportNotice('')
      setImportError('')
      setEditing(source)
      setTitle(source.title)
      setContent(result.data.content)
      setKind(source.kind)
      setOriginalBytes(source.byte_size)
      setFormError('')
      setComposer(true)
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setOpening(null)
      setBusy(false)
    }
  }
  function closeEditor() {
    touch({ title: false, content: false })
    setOriginalText('')
    setComposer(false)
    setEditing(null)
    setContent('')
    setFormError('')
  }
  async function readFile(file: File | undefined) {
    if (!file || !subject || busy) return
    setImportNotice('')
    setImportError('')
    setFormError('')
    if (file.size > available) {
      setImportError(
        'This subject has too little space for that file. Remove an unused source or use a smaller file.',
      )
      return
    }
    setBusy(true)
    setProgress('Reading file…')
    const controller = new AbortController()
    importController.current = controller
    try {
      const text = await extractFile(
        file,
        (value) => {
          if (alive.current) setProgress(value)
        },
        controller.signal,
      )
      controller.signal.throwIfAborted()
      checkCapacity(text, available, file.size)
      if (alive.current) {
        touch({ title: true, content: true })
        setContent(text)
        setTitle((current) => current || file.name.slice(0, 160))
        setImportNotice('Text imported. Review it before saving.')
        setOriginalBytes(file.size)
        setKind(file.name.toLowerCase().endsWith('.pdf') ? 'pdf' : 'text')
      }
    } catch (cause) {
      if (alive.current) {
        if (controller.signal.aborted) setImportNotice('Import cancelled. Your text is unchanged.')
        else {
          setImportError(errorMessage(cause))
        }
      }
    } finally {
      importController.current = null
      if (alive.current) {
        setBusy(false)
        setProgress('')
      }
    }
  }
  async function ensureSubject(key: string, name: string) {
    async function findOrCreate() {
      const rows = await loadSubjects()
      const existing = rows.find((item) => item.key === key)?.id
      if (existing) return existing
      const created = await client.from('subjects').insert({ name }).select('id').single()
      if (created.error) throw created.error
      return created.data.id
    }
    // Two tabs can save the first source for the same subject at once.
    return navigator.locks
      ? navigator.locks.request('chalkpost:subject:' + key, findOrCreate)
      : findOrCreate()
  }

  async function saveSource(event: FormEvent) {
    event.preventDefault()
    if (!subject || busy) return
    touch({ title: true, content: true })
    const parsed = sourceSchema.safeParse({ title, content, kind })
    if (!parsed.success) {
      document.getElementById('source-' + parsed.error.issues[0].path[0].toString())?.focus()
      return
    }
    if (contentError) {
      document.getElementById('source-content')?.focus()
      return
    }
    setSaving(true)
    setBusy(true)
    setFormError('')
    try {
      const byte_size = checkCapacity(parsed.data.content, available, originalBytes)
      const subjectId = subject.id ?? (await ensureSubject(subject.key, subject.name))
      const values = { ...parsed.data, byte_size }
      const result = editing
        ? await client
            .from('subject_sources')
            .update(values)
            .eq('id', editing.id)
            .select('id')
            .single()
        : await client
            .from('subject_sources')
            .insert({ ...values, subject_id: subjectId })
            .select('id')
            .single()
      if (result.error) throw result.error
      closeEditor()
      setSearch('')
      toast.success(editing ? 'Source updated.' : 'Source added to this subject.', {
        id: 'library-result',
        duration: 2500,
      })
      await refresh()
    } catch (cause) {
      setFormError(errorMessage(cause))
    } finally {
      setSaving(false)
      setBusy(false)
    }
  }
  async function confirmRemove() {
    if (!remove || busy) return
    setBusy(true)
    setRemoveError('')
    setError('')
    try {
      const result = await client
        .from('subject_sources')
        .delete()
        .eq('id', remove.id)
        .select('id')
        .single()
      if (result.error) throw result.error
      setRemove(null)
      toast.success('Removed from your library.', { id: 'library-result', duration: 2500 })
      await refresh()
    } catch (cause) {
      setRemoveError(errorMessage(cause) + ' Try removing the source again.')
    } finally {
      setBusy(false)
    }
  }
  const query = search.trim().toLowerCase()
  const filtered = sources.filter((item) => item.title.toLowerCase().includes(query))
  const full = Boolean(subject && subject.used_bytes >= libraryLimit)
  const hasSources = sources.length > 0
  function chooseSubject(key: string) {
    if (key === selected || busy) return
    if (sourceDirty) setLeaveSubject(key)
    else setSelected(key)
  }
  const showSearch = sources.length > 1 || Boolean(search)
  const addSource = !full && (
    <Button disabled={busy} onClick={resetComposer}>
      <Plus />
      Add source
    </Button>
  )
  if (!subjects) {
    return (
      <div className="library-page">
        <PageHeader title="Subject library" />
        {error ? (
          <Notice error>
            {error}{' '}
            <Button variant="outline" onClick={() => void refresh()}>
              Try again
            </Button>
          </Notice>
        ) : (
          <div role="status" aria-label="Loading subjects">
            <Skeleton className="h-12" />
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="library-page">
      <PageHeader title="Subject library" />
      {error && (
        <Notice error>
          {error}{' '}
          <Button variant="outline" disabled={busy} onClick={() => void refresh()}>
            Try again
          </Button>
        </Notice>
      )}
      <div className="library-layout">
        <aside className="library-subjects" aria-label="Subjects">
          <h2>Subjects</h2>
          <div className="library-subject-picker">
            <SelectField
              label="Subject"
              options={subjects.map(({ key, name }) => ({ id: key, name }))}
              value={selected}
              onChange={chooseSubject}
              isDisabled={busy}
            />
          </div>
          <ul>
            {subjects.map((item) => (
              <li key={item.key}>
                <Button
                  className="library-subject-button"
                  variant={item.key === selected ? 'secondary' : 'ghost'}
                  aria-pressed={item.key === selected}
                  disabled={busy}
                  onClick={() => chooseSubject(item.key)}
                >
                  <BookOpen />
                  <span>{item.name}</span>
                  {item.key === selected && <Check aria-hidden="true" />}
                </Button>
              </li>
            ))}
          </ul>
        </aside>
        <section
          className="library-main"
          aria-label="Subject sources"
          aria-busy={busy || sourceLoading}
        >
          {subject && (
            <>
              <div className="library-subject-heading" data-summary={!composer && hasSources}>
                <div>
                  <h2>{subject.name}</h2>
                  {!composer && hasSources && !sourceLoading && (
                    <p>
                      {sources.length} {sources.length === 1 ? 'source' : 'sources'}
                    </p>
                  )}
                </div>
                {!composer && (hasSources || full) && (
                  <div className="library-capacity">
                    <span>{formatBytes(subject.used_bytes)} of 10 MB used for {subject.name}</span>
                    <Progress
                      aria-label="Subject storage used"
                      value={Math.min(100, (subject.used_bytes / libraryLimit) * 100)}
                    />
                  </div>
                )}
                {!composer && hasSources && !showSearch && addSource}
              </div>
              {full && !composer && <Notice>Storage is full. Remove a source to make room.</Notice>}
              {composer ? (
                <Card className="library-composer">
                  <CardContent>
                    <form noValidate onSubmit={saveSource} className="library-form">
                      <div className="library-content-heading">
                        <h3 ref={composerHeading} tabIndex={-1}>
                          {editing ? 'Edit source' : 'Add source'}
                        </h3>
                        <input
                          hidden
                          ref={upload}
                          type="file"
                          accept=".pdf,.txt,.md,.markdown"
                          onChange={(event) => {
                            const file = event.target.files?.[0]
                            event.target.value = ''
                            if (!file) return
                            if (content.trim()) setPendingFile(file)
                            else void readFile(file)
                          }}
                        />
                        {progress ? (
                          <div className="library-actions">
                            <span role="status">{progress}</span>
                            <Button
                              type="button"
                              variant="outline"
                              onClick={() => importController.current?.abort()}
                            >
                              Cancel import
                            </Button>
                          </div>
                        ) : (
                          <Button
                            type="button"
                            variant="outline"
                            disabled={busy}
                            aria-describedby="import-hint"
                            onClick={() => upload.current?.click()}
                          >
                            {content.trim() ? 'Replace from file' : 'Import file'}
                          </Button>
                        )}
                      </div>
                      <FieldDescription id="import-hint">
                        PDF, TXT or Markdown. Only text is saved.
                      </FieldDescription>
                      <FieldError>{importError}</FieldError>
                      {importNotice && (
                        <p role="status" className="text-sm">
                          {importNotice}
                        </p>
                      )}
                      <fieldset disabled={busy} className="library-form">
                        <div className="library-form-row">
                          <Field>
                            <FieldLabel htmlFor="source-title">Title</FieldLabel>
                            <Input
                              id="source-title"
                              placeholder="e.g. Chapter 3 · Motion"
                              onBlur={() => touch((previous) => ({ ...previous, title: true }))}
                              aria-invalid={Boolean(titleError)}
                              aria-describedby={titleError ? 'source-title-error' : undefined}
                              maxLength={160}
                              required
                              value={title}
                              onChange={(event) => {
                                touch((previous) => ({ ...previous, title: true }))
                                setFormError('')
                                setImportError('')
                                setTitle(event.target.value)
                              }}
                            />
                            <FieldError id="source-title-error">{titleError}</FieldError>
                          </Field>
                          <SelectField
                            label="Type"
                            isDisabled={busy}
                            options={kindOptions}
                            value={kind}
                            onChange={(value) => setKind(value as SourceKind)}
                          />
                        </div>
                        <Field>
                          <FieldLabel htmlFor="source-content">Content</FieldLabel>
                          <Textarea
                            id="source-content"
                            onBlur={() => touch((previous) => ({ ...previous, content: true }))}
                            aria-invalid={Boolean(contentError)}
                            aria-describedby={contentError ? 'source-content-error source-capacity' : 'source-capacity'}
                            className="library-text"
                            required
                            value={content}
                            onChange={(event) => {
                              touch((previous) => ({ ...previous, content: true }))
                              setFormError('')
                              setImportError('')
                              setImportNotice('')
                              setContent(event.target.value)
                            }}
                            placeholder="Paste notes, test questions or past paper text here…"
                          />
                          <FieldError id="source-content-error">{contentError}</FieldError>
                          <FieldDescription id="source-capacity">
                            After saving, {subject.name} would use {formatBytes(projectedUsage)} of its 10 MB limit.
                            {' '}Each subject has its own limit.
                          </FieldDescription>
                        </Field>
                        <FieldError>{formError}</FieldError>
                        <div className="library-actions">
                          <Button
                            type="button"
                            variant="outline"
                            disabled={busy}
                            onClick={() => (sourceDirty ? setDiscard(true) : closeEditor())}
                          >
                            Cancel
                          </Button>
                          <Button type="submit" disabled={busy || !sourceDirty} aria-busy={saving}>
                            {saving ? 'Saving…' : editing ? 'Save changes' : 'Save source'}
                          </Button>
                        </div>
                      </fieldset>
                    </form>
                  </CardContent>
                </Card>
              ) : hasSources && showSearch ? (
                <div className="library-toolbar">
                  <Field>
                    <FieldLabel htmlFor="source-search" className="sr-only">
                      Find a source
                    </FieldLabel>
                    <Input
                      id="source-search"
                      type="search"
                      placeholder="Find a source…"
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                    />
                  </Field>
                  {addSource}
                </div>
              ) : null}
              {composer ? null : sourceLoading ? (
                <div role="status" aria-label="Loading sources" className="library-form">
                  <Skeleton className="h-20" />
                  <Skeleton className="h-20" />
                </div>
              ) : filtered.length ? (
                <ul className="library-source-list">
                  {filtered.map((item) => (
                    <li key={item.id}>
                      <Button
                        variant="ghost"
                        className="library-source-open"
                        disabled={busy}
                        aria-label={'Edit ' + item.title}
                        onClick={() => void openSource(item)}
                      >
                        <span className="library-source-info">
                          <strong>{item.title}</strong>
                          <span>
                            {kindNames[item.kind]} · {formatBytes(item.byte_size)} ·{' '}
                            {new Date(item.created_at).toLocaleDateString('en-GB', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                            })}
                          </span>
                        </span>
                        {opening === item.id ? (
                          <span role="status">Opening…</span>
                        ) : (
                          <ChevronRight aria-hidden="true" />
                        )}
                      </Button>
                      <div className="library-actions">
                        <Button
                          variant="ghost"
                          disabled={busy}
                          aria-label={'Remove source ' + item.title}
                          onClick={() => {
                            toast.dismiss('library-result')
                            setRemoveError('')
                            setRemove({ id: item.id, name: item.title })
                          }}
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                !error && (
                  <Empty
                    pose={hasSources ? 'search' : 'peek'}
                    title={hasSources ? 'No matching sources' : 'No sources yet'}
                    description={
                      hasSources
                        ? 'Try a different title or clear your search.'
                        : 'Add notes, tests or past papers to generate questions.'
                    }
                    action={
                      hasSources ? (
                        <Button
                          variant="outline"
                          onClick={() => {
                            setSearch('')
                            document.getElementById('source-search')?.focus()
                          }}
                        >
                          Clear search
                        </Button>
                      ) : (
                        addSource
                      )
                    }
                  />
                )
              )}
            </>
          )}
        </section>
      </div>
      <Dialog
        open={!!pendingFile}
        onOpenChange={(open) => {
          if (!open) setPendingFile(null)
        }}
      >
        <DialogContent className="library-dialog">
          <DialogHeader>
            <DialogTitle>Replace the current content?</DialogTitle>
            <DialogDescription className="break-all">
              Importing {pendingFile?.name} replaces the text and updates the type. Your title stays
              the same. Changes are saved only when you submit the form.
            </DialogDescription>
          </DialogHeader>
          <div className="library-actions">
            <Button variant="outline" onClick={() => setPendingFile(null)}>
              Keep content
            </Button>
            <Button
              onClick={() => {
                const file = pendingFile
                setPendingFile(null)
                if (file) void readFile(file)
              }}
            >
              Replace content
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!remove}
        onOpenChange={(open) => {
          if (!busy && !open) setRemove(null)
        }}
      >
        <DialogContent className="library-dialog">
          <DialogHeader>
            <DialogTitle>Remove source?</DialogTitle>
            <DialogDescription className="[overflow-wrap:anywhere]">
              “{remove?.name}” will be permanently deleted. Existing tests will stay available.
            </DialogDescription>
          </DialogHeader>
          <FieldError>{removeError}</FieldError>
          <div className="library-actions">
            <Button variant="destructive" disabled={busy} onClick={() => void confirmRemove()}>
              {busy ? 'Removing…' : 'Remove'}
            </Button>
            <Button variant="outline" disabled={busy} onClick={() => setRemove(null)}>
              Cancel
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog
        open={leaveSubject !== null || discard}
        onOpenChange={(open) => {
          if (!open) {
            setLeaveSubject(null)
            setDiscard(false)
          }
        }}
      >
        <DialogContent className="library-dialog">
          <DialogHeader>
            <DialogTitle>Discard unsaved changes?</DialogTitle>
            <DialogDescription>
              {leaveSubject
                ? 'Switching subjects will discard unsaved source edits.'
                : 'Your edits will be lost if you close this source.'}
            </DialogDescription>
          </DialogHeader>
          <div className="library-actions">
            <Button
              onClick={() => {
                if (leaveSubject) setSelected(leaveSubject)
                if (discard) closeEditor()
                setLeaveSubject(null)
                setDiscard(false)
              }}
            >
              Discard changes
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                setLeaveSubject(null)
                setDiscard(false)
              }}
            >
              Keep editing
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
