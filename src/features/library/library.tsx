import { SubjectIcon } from '../../components/subject-icon'
import { useOnReturn } from '../../hooks/use-on-return'
import { librarySubjects } from '../../domain/subjects'
import { useUnsavedChanges } from '../../hooks/use-unsaved-changes'
import { useWorkspaceToast } from '../../components/workspace-notifications'
import { useCallback, useMemo, useEffect, useRef, useState, type FormEvent } from 'react'
import { errorMessage, type Backend } from '../../data/backend'
import { loadPages } from '../../data/load-pages'
import { feedbackForAction } from '../../lib/haptics'
import { BookOpen, ChevronRight, ClipboardList, Plus, Search, TestPaper, Trash2 } from '../../components/icons'
import { Empty, Notice, SelectField } from '../../components/classroom'
import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/input'
import { Textarea } from '../../components/ui/textarea'
import { Field, FieldLabel, FieldError, FieldDescription } from '../../components/ui/field'
import { Card, CardContent } from '../../components/ui/card'
import { Progress } from '../../components/ui/progress'
import { Skeleton } from '../../components/ui/skeleton'
import { LoadingRegion, LoadingRows } from '../../components/loading-layout'
import { PageState } from '../../components/page-state'
import { SaveOfflineSource } from '../../offline/library-reader'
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
  version: number
}
const sourceColumns = 'id,subject_id,title,kind,byte_size,created_at,version'

const kindNames: Record<SourceKind, string> = {
  pdf: 'PDF',
  text: 'Text',
  notes: 'Notes',
  past_paper: 'Past paper',
  test: 'Test',
}
const kindOptions = Object.entries(kindNames).map(([id, name]) => ({ id, name }))

export function Library({ client, userId }: { client: Backend; userId: string }) {
  const toast = useWorkspaceToast()
  const [subjects, setSubjects] = useState<ReturnType<typeof librarySubjects> | null>(null)
  const [selected, setSelected] = useState('')
  const [sourceList, setSourceList] = useState<{ subjectId: string; revision: number; rows: Source[] } | null>(null)
  const [revision, reloadSources] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
  const [readingSources, setReadingSources] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [pendingFile, setPendingFile] = useState<File | null>(null)
  const [saving, setSaving] = useState(false)
  const [progress, setProgress] = useState('')
  const [leaveSubject, setLeaveSubject] = useState<string | null>(null)
  const [discard, setDiscard] = useState(false)
  const [composer, setComposer] = useState(false)
  const [editing, setEditing] = useState<Source | null>(null)
  const [sourceConflict, setSourceConflict] = useState(false)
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
  const [textHidden, setTextHidden] = useState(false)
  const [loadingText, setLoadingText] = useState(false)
  const [remove, setRemove] = useState<{
    id: string
    name: string
    version: number
  } | null>(null)
  const [search, setSearch] = useState('')
  const subjectRequest = useRef<AbortController>(null)
  const alive = useRef(true)
  const upload = useRef<HTMLInputElement>(null)
  const composerHeading = useRef<HTMLHeadingElement>(null)
  const returnTarget = useRef<string | null>(null)
  const removalResolved = useRef(false)
  const importController = useRef<AbortController | null>(null)
  const subject = subjects?.find((item) => item.key === selected)
  const subjectId = subject?.id
  const sources = subjectId && sourceList?.subjectId === subjectId ? sourceList.rows : []
  const sourceLoading = Boolean(subjectId && sourceList?.subjectId !== subjectId)
  const draftBytes = useMemo(
    () => chargedBytes(content.trim(), originalBytes),
    [content, originalBytes],
  )
  const sourceToUpdate = sourceConflict ? null : editing
  const available = libraryLimit - (subject?.used_bytes ?? 0) + (sourceToUpdate?.byte_size ?? 0)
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
      subjectRequest.current?.abort()
      importController.current?.abort()
    }
  }, [])
  const readSubjects = useCallback(async (signal?: AbortSignal) =>
    librarySubjects(await loadPages((from, to) => {
      const query = client.from('subjects').select('id,name,used_bytes').order('name').order('id').range(from, to)
      return signal ? query.abortSignal(signal) : query
    }, signal)), [client])

  const refresh = useCallback(async () => {
    subjectRequest.current?.abort()
    const controller = new AbortController()
    subjectRequest.current = controller
    setError('')
    setRefreshing(true)
    try {
      const items = await readSubjects(controller.signal)
      if (controller.signal.aborted) return
      setSubjects(items)
      setSelected(current => items.some(item => item.key === current) ? current : items[0].key)
      reloadSources(current => current + 1)
    } catch {
      if (!controller.signal.aborted) setError('Could not update your subject library. Check your connection and try again.')
    } finally {
      if (!controller.signal.aborted) setRefreshing(false)
    }
  }, [readSubjects])
  useEffect(() => {
    void refresh()
    return () => subjectRequest.current?.abort()
  }, [refresh])

  useEffect(() => {
    setSearch('')
    setOriginalText('')
    setComposer(false)
    setError('')
  }, [selected])
  useEffect(() => {
    if (!subjectId) {
      setReadingSources(false)
      return
    }
    const controller = new AbortController()
    const signal = controller.signal
    setReadingSources(true)
    setError('')
    void loadPages((from, to) =>
      client.from('subject_sources').select(sourceColumns)
        .eq('subject_id', subjectId)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(from, to)
        .abortSignal(signal), signal)
      .then(rows => {
        if (!signal.aborted) setSourceList({ subjectId, revision, rows })
      })
      .catch(() => {
        if (signal.aborted) return
        setSourceList(current => ({ subjectId, revision, rows: current?.subjectId === subjectId ? current.rows : [] }))
        setError('Could not update sources for this subject. Check your connection and try again.')
      })
      .finally(() => {
        if (!signal.aborted) setReadingSources(false)
      })
    return () => controller.abort()
  }, [client, subjectId, revision])
  useOnReturn(() => {
    if (!busy) void refresh()
  })

  function resetComposer() {
    setTextHidden(false)
    returnTarget.current = 'library-add-source'
    toast.dismiss('library-result')
    setImportNotice('')
    setImportError('')
    touch({ title: false, content: false })
    setOriginalText('')
    setEditing(null)
    setSourceConflict(false)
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
  const restoreFocus = useCallback(() => {
    if (composer || busy || sourceLoading || readingSources || refreshing || !returnTarget.current) return
    if (subjectId && sourceList?.revision !== revision) return
    const target = document.getElementById(returnTarget.current)
      ?? document.querySelector<HTMLElement>('#source-search:enabled')
      ?? document.getElementById('library-add-source')
    if (!target || target.matches(':disabled')) return
    target.focus()
    if (document.activeElement === target) returnTarget.current = null
  }, [composer, busy, sourceLoading, readingSources, refreshing, subjectId, sourceList, revision])
  useEffect(restoreFocus, [restoreFocus])
  function openSource(source: Source) {
    resetComposer()
    setEditing(source)
    setTitle(source.title)
    setKind(source.kind)
    setOriginalBytes(source.byte_size)
    setTextHidden(true)
    returnTarget.current = 'library-source-' + source.id
  }
  async function fetchSourceText(source: Source) {
    const result = await client.from('subject_sources').select('content')
      .eq('id', source.id).eq('version', source.version).maybeSingle()
    if (result.error) throw result.error
    if (!result.data) throw new Error('This source changed or was removed. Reopen it to see the latest version.')
    return result.data.content
  }
  async function revealText() {
    if (!editing || busy) return
    setBusy(true)
    setLoadingText(true)
    setFormError('')
    try {
      const text = await fetchSourceText(editing)
      if (!alive.current) return
      setOriginalText(text)
      setContent(text)
      setTextHidden(false)
      requestAnimationFrame(() => document.getElementById('source-content')?.focus())
    } catch (cause) {
      if (alive.current) setFormError(errorMessage(cause))
    } finally {
      if (alive.current) {
        setBusy(false)
        setLoadingText(false)
      }
    }
  }
  function closeEditor() {
    touch({ title: false, content: false })
    setOriginalText('')
    setComposer(false)
    setEditing(null)
    setSourceConflict(false)
    setContent('')
    setFormError('')
  }
  async function readFile(file: File | undefined) {
    if (!file || !subject || busy) return
    const feedback = feedbackForAction(composerHeading.current)
    setImportNotice('')
    setImportError('')
    setFormError('')
    if (file.size > available) {
      setImportError(
        'This subject has too little space for that file. Remove an unused source or use a smaller file.',
      )
      feedback('error')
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
        setTextHidden(false)
        setContent(text)
        setTitle((current) => current || file.name.slice(0, 160))
        setImportNotice('Text imported. Review it before saving.')
        setOriginalBytes(file.size)
        setKind(file.name.toLowerCase().endsWith('.pdf') ? 'pdf' : 'text')
        feedback('success')
      }
    } catch (cause) {
      if (alive.current) {
        if (controller.signal.aborted) setImportNotice('Import cancelled. Your text is unchanged.')
        else {
          setImportError(errorMessage(cause))
          feedback('error')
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
  async function saveSource(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!subject || busy) return
    const feedback = feedbackForAction(event.currentTarget)
    touch({ title: true, content: !textHidden })
    if (!sourceSchema.shape.title.safeParse(title).success) {
      document.getElementById('source-title')?.focus()
      feedback('error')
      return
    }
    setSaving(true)
    setBusy(true)
    setFormError('')
    try {
      // The versioned update RPC requires the original body even for a title-only edit.
      const text = textHidden && editing ? await fetchSourceText(editing) : content
      if (!alive.current) return
      const parsed = sourceSchema.safeParse({ title, content: text, kind })
      if (!parsed.success || contentError) {
        if (textHidden) {
          setOriginalText(text)
          setContent(text)
          setTextHidden(false)
        }
        touch({ title: true, content: true })
        requestAnimationFrame(() => document.getElementById('source-content')?.focus())
        feedback('error')
        return
      }
      const body = textHidden ? text : parsed.data.content
      const byte_size = checkCapacity(body, available, originalBytes)
      if (sourceToUpdate) {
        const result = await client.rpc('update_subject_source', {
          p_source_id: sourceToUpdate.id,
          p_version: sourceToUpdate.version,
          p_title: parsed.data.title,
          p_kind: parsed.data.kind,
          p_byte_size: byte_size,
          p_content: body,
        })
        if (result.error) throw result.error
        if (!result.data) {
          if (textHidden) {
            setOriginalText(text)
            setContent(text)
          }
          setTextHidden(false)
          setSourceConflict(true)
          feedback('error')
          await refresh()
          return
        }
      } else {
        let subjectId = subject.id
        if (!subjectId) {
          const result = await client.rpc('get_or_create_subject', { p_name: subject.name })
          if (result.error) throw result.error
          subjectId = result.data
        }
        const result = await client.from('subject_sources')
          .insert({ ...parsed.data, byte_size, subject_id: subjectId })
        if (result.error) throw result.error
        if (sourceConflict) returnTarget.current = 'library-add-source'
      }
      closeEditor()
      setSearch('')
      toast.success(sourceToUpdate ? 'Source updated.' : 'Source added to this subject.', {
        id: 'library-result',
        duration: 2500,
      })
      feedback('success')
      await refresh()
    } catch (cause) {
      setFormError(errorMessage(cause))
      feedback('error')
    } finally {
      setSaving(false)
      setBusy(false)
    }
  }
  async function confirmRemove(origin: HTMLButtonElement) {
    if (!remove || busy) return
    const feedback = feedbackForAction(origin)
    setBusy(true)
    setRemoveError('')
    setError('')
    try {
      const result = await client.rpc('delete_subject_source', {
        p_source_id: remove.id,
        p_version: remove.version,
      })
      if (result.error) throw result.error
      removalResolved.current = true
      if (!result.data) {
        returnTarget.current = 'library-source-' + remove.id
        setRemove(null)
        toast.error('This source changed or was already removed. Review the latest sources.', { id: 'library-result' })
        feedback('error')
        await refresh()
        return
      }
      const remaining = filtered.filter(item => item.id !== remove.id)
      const index = filtered.findIndex(item => item.id === remove.id)
      const next = remaining[Math.min(index, remaining.length - 1)] ?? sources.find(item => item.id !== remove.id)
      if (!remaining.length) setSearch('')
      returnTarget.current = next ? 'library-source-' + next.id : 'library-add-source'
      setRemove(null)
      toast.success('Removed from your library.', { id: 'library-result', duration: 2500 })
      feedback('success')
      await refresh()
    } catch (cause) {
      setRemoveError(errorMessage(cause) + ' Try removing the source again.')
      feedback('error')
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
    else {
      returnTarget.current = null
      setSelected(key)
    }
  }
  const sourceToolbar = (
    <div className="library-toolbar">
      <Field>
        <FieldLabel htmlFor="source-search" className="sr-only">
          Find a source
        </FieldLabel>
        <div className="library-search">
          <Search aria-hidden="true" />
          <Input
            id="source-search"
            disabled={!subject || sourceLoading || !hasSources}
            type="search"
            placeholder="Find a source…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
      </Field>
      <div className="library-capacity">
        <span>{subject ? formatBytes(subject.used_bytes) + ' of 10 MB used' : <Skeleton className="h-4 w-28" />}</span>
        <Progress aria-label="Subject storage used" value={Math.min(100, ((subject?.used_bytes ?? 0) / libraryLimit) * 100)} />
      </div>
    </div>
  )
  const addSource = !full && (
    <Button id="library-add-source" disabled={busy} onClick={resetComposer}>
      <Plus />
      Add source
    </Button>
  )
  if (!subjects) {
    return (
      <div className="library-page">
        {!error && <h1 className="sr-only">Subject library</h1>}
        {error ? (
          <PageState
            title="Could not load your library"
            description="Check your connection, then try again to see your subjects and sources."
            action={<Button disabled={refreshing} onClick={() => void refresh()}>Try again</Button>}
          />
        ) : (
          <LoadingRegion label="Loading subject library">
            <div className="library-layout">
              <div className="library-subjects">
                <div className="library-subject-picker"><SelectField label="Subject" options={[]} value="" onChange={() => {}} isDisabled /></div>
                <ul><li><LoadingRows count={6} /></li></ul>
              </div>
              <div className="library-main">
                <div className="library-subject-heading" data-summary="true">
                  <div className="library-heading-copy"><Skeleton className="library-title-placeholder h-7 w-28" /></div>
                  <Skeleton className="h-9 w-28" />
                </div>
                <div className="library-collection">
                  {sourceToolbar}
                  <LoadingRows count={4} />
                </div>
              </div>
            </div>
          </LoadingRegion>
        )}
      </div>
    )
  }

  return (
    <div className="library-page">
      {error && (
        <Notice error>
          {error}{' '}
          <Button variant="outline" disabled={busy || refreshing || readingSources} onClick={() => void refresh()}>
            Try again
          </Button>
        </Notice>
      )}
      {(refreshing || readingSources) && !sourceLoading && (
        <p role="status" className="sr-only">Updating library…</p>
      )}
      <div className="library-layout">
        <aside className="library-subjects" aria-label="Subjects">
          <h2>Subjects</h2>
          <div className="library-subject-picker">
            <SelectField
              label="Subject"
              options={subjects.map(({ key, name }) => ({ id: key, name, icon: <SubjectIcon subject={name} /> }))}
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
                  <SubjectIcon subject={item.name} />
                  <span>{item.name}</span>
                </Button>
              </li>
            ))}
          </ul>
        </aside>
        <section
          className="library-main"
          aria-label="Subject sources"
          aria-busy={busy || sourceLoading || refreshing || readingSources}
        >
          {subject && (
            <>
              <div className="library-subject-heading" data-summary={!composer}>
                <div className="library-heading-copy">
                  <SubjectIcon subject={subject.name} size={36} />
                  <h1>{subject.name}</h1>
                </div>
                {!composer && addSource}
              </div>
              {full && !composer && <Notice>Storage is full. Remove a source to make room.</Notice>}
              <div className={composer ? 'library-editor-wrap' : 'library-collection'}>
                {composer ? (
                  <Card className="library-composer">
                    <CardContent>
                      <form noValidate onSubmit={saveSource} className="library-form">
                        <div className="library-content-heading">
                          <div className="library-composer-title">
                            <h2 ref={composerHeading} tabIndex={-1}>{editing ? 'Edit source' : 'Add source'}</h2>
                            <FieldDescription id="import-hint"><span className="max-md:hidden">Import text from a </span>PDF, TXT or Markdown<span className="max-md:hidden"> file.</span></FieldDescription>
                          </div>
                          <input
                            hidden
                            ref={upload}
                            type="file"
                            accept=".pdf,.txt,.md,.markdown"
                            onChange={(event) => {
                              const file = event.target.files?.[0]
                              event.target.value = ''
                              if (!file) return
                              if (textHidden || content.trim()) setPendingFile(file)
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
                              {textHidden || content.trim() ? <>Replace<span className="max-md:hidden"> from</span> file</> : 'Import file'}
                            </Button>
                          )}
                        </div>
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
                            {textHidden ? (
                              <Button type="button" id="source-content" variant="outline" disabled={busy}
                                className="library-reveal-text" aria-label={loadingText ? "Loading content" : "Show content"} aria-busy={loadingText} onClick={() => void revealText()}>
                                <span className="library-preview-sample" aria-hidden="true">
                                  Lorem ipsum dolor sit amet, consectetur adipiscing elit. Integer posuere erat a ante venenatis dapibus.
                                  Donec ullamcorper nulla non metus auctor fringilla. Sed posuere consectetur est at lobortis.
                                </span>
                                <span className="library-preview-action">
                                  <BookOpen aria-hidden="true" />
                                  {loadingText ? 'Loading content…' : 'Show content'}
                                </span>
                              </Button>
                            ) : <Textarea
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
                            }
                            <FieldError id="source-content-error">{contentError}</FieldError>
                          </Field>
                          <FieldError>{formError}</FieldError>
                          {sourceConflict && (
                            <Notice error>
                              This source changed or was removed after you opened it.
                              Your edits are still here. Save them as a new source.
                            </Notice>
                          )}
                          {editing && !sourceDirty && !sourceConflict && !busy && <SaveOfflineSource key={editing.id} userId={userId}
                            source={{ id: editing.id, title: editing.title, subject: subject.name, version: editing.version }}
                            loadContent={() => textHidden ? fetchSourceText(editing) : Promise.resolve(originalText)} />}
                          <div className="library-composer-footer">
                            <FieldDescription id="source-capacity">
                              {subject.name} storage after save: {formatBytes(projectedUsage)} / 10 MB
                            </FieldDescription>
                            <div className="library-actions">
                            <Button
                              type="button"
                              variant="outline"
                              disabled={busy}
                              onClick={() => (sourceDirty ? setDiscard(true) : closeEditor())}
                            >
                              Cancel
                            </Button>
                            <Button type="submit" disabled={busy || (!sourceDirty && !sourceConflict)} aria-busy={saving}>
                              {saving ? 'Saving…' : sourceConflict ? 'Save as new source' : editing ? 'Save changes' : 'Save source'}
                            </Button>
                            </div>
                          </div>
                        </fieldset>
                      </form>
                    </CardContent>
                  </Card>
                ) : sourceToolbar}
                {composer ? null : sourceLoading ? (
                  <LoadingRegion label="Loading sources"><LoadingRows count={4} /></LoadingRegion>
                ) : filtered.length ? (
                  <ul className="library-source-list">
                    {filtered.map((item) => (
                      <li key={item.id}>
                        <Button
                          variant="ghost"
                          id={'library-source-' + item.id}
                          className="library-source-open"
                          disabled={busy}
                          aria-label={'Edit ' + item.title}
                          onClick={() => void openSource(item)}
                        >
                          <span className="library-file-icon" data-kind={item.kind} aria-hidden="true">
                            {item.kind === 'notes' ? <BookOpen /> : item.kind === 'test' || item.kind === 'past_paper' ? <ClipboardList /> : <TestPaper />}
                          </span>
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
                          <ChevronRight aria-hidden="true" />
                        </Button>
                        <div className="library-actions">
                          <Button
                            variant="ghost"
                            disabled={busy}
                            aria-label={'Remove source ' + item.title}
                            onClick={() => {
                              toast.dismiss('library-result')
                              setRemoveError('')
                              removalResolved.current = false
                              setRemove({ id: item.id, name: item.title, version: item.version })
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
                        ) : undefined
                      }
                    />
                  )
                )}
              </div>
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
        onOpenChangeComplete={open => { if (!open) restoreFocus() }}
        onOpenChange={(open) => {
          if (!busy && !open) setRemove(null)
        }}
      >
        <DialogContent className="library-dialog" finalFocus={() => !removalResolved.current}>
          <DialogHeader>
            <DialogTitle>Remove source?</DialogTitle>
            <DialogDescription className="[overflow-wrap:anywhere]">
              “{remove?.name}” will be permanently deleted. Existing tests will stay available.
            </DialogDescription>
          </DialogHeader>
          <FieldError>{removeError}</FieldError>
          <div className="library-actions">
            <Button variant="destructive" disabled={busy} onClick={(event) => void confirmRemove(event.currentTarget)}>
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
                if (leaveSubject) {
                  returnTarget.current = null
                  setSelected(leaveSubject)
                }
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
