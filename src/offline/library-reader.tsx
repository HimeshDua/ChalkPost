import { useCallback, useEffect, useRef, useState } from 'react'
import { Button, buttonVariants } from '../components/ui/button'
import { PageState } from '../components/page-state'
import { SubjectIcon } from '../components/subject-icon'
import { DisclosureCaret } from '../components/disclosure-caret'
import { offlineClassroomEnabled } from './classroom-cache'
import { listOfflineLibrary, offlineLibraryTTL, removeOfflineLibrarySource, saveOfflineLibrarySource, type OfflineLibrarySource } from './library-files'

function useCopies(userId: string) {
  const [loaded, setLoaded] = useState(() => ({ userId, result: listOfflineLibrary(userId) }))
  const result = loaded.userId === userId ? loaded.result : listOfflineLibrary(userId)
  const refresh = useCallback(() => setLoaded({ userId, result: listOfflineLibrary(userId) }), [userId])
  useEffect(() => {
    const update = refresh
    update()
    window.addEventListener('storage', update)
    window.addEventListener('chalkpost:offline-cleared', update)
    window.addEventListener('chalkpost:offline-library-updated', update)
    return () => {
      window.removeEventListener('storage', update)
      window.removeEventListener('chalkpost:offline-cleared', update)
      window.removeEventListener('chalkpost:offline-library-updated', update)
    }
  }, [refresh])
  useEffect(() => {
    if (!result.files.length) return
    const expires = Math.min(...result.files.map(file => file.savedAt + offlineLibraryTTL))
    const timer = window.setTimeout(refresh, Math.max(1, expires - Date.now() + 1))
    return () => window.clearTimeout(timer)
  }, [result, refresh])
  return { result, refresh }
}
const announceChange = () => window.dispatchEvent(new Event('chalkpost:offline-library-updated'))

export function SaveOfflineSource({ userId, source, loadContent }: { userId: string; source: Omit<OfflineLibrarySource, 'content'>; loadContent: () => Promise<string> }) {
  const { result, refresh } = useCopies(userId)
  const [message, setMessage] = useState('')
  const [failed, setFailed] = useState(false)
  const saved = result.files.find(file => file.id === source.id)
  const [saving, setSaving] = useState(false)
  const active = useRef(true)
  useEffect(() => {
    active.current = true
    return () => { active.current = false }
  }, [])
  if (!offlineClassroomEnabled(userId)) return (
    <a href="#/profile" aria-label="Enable offline reading in Profile"
      className={buttonVariants({ variant: 'outline', size: 'sm' }) + ' relative justify-self-start pointer-coarse:after:absolute pointer-coarse:after:-inset-y-1.5 pointer-coarse:after:inset-x-0'}>
      <svg className="size-4" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M7 16a5 5 0 0 1-.6-10 6.2 6.2 0 0 1 11.5 1.6A4.3 4.3 0 0 1 18 16Z" fill="#B6D9FF" stroke="#396492" strokeWidth="1.5" />
        <path d="M12 11v9m-3.3-3.4L12 20l3.3-3.4" stroke="#087E67" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      Enable offline reading
    </a>
  )
  async function save() {
    if (saving) return
    setSaving(true)
    setMessage('')
    try {
      const content = await loadContent()
      if (!active.current) return
      const outcome = saveOfflineLibrarySource(userId, { ...source, content })
      setFailed(!outcome.ok)
      setMessage(outcome.ok ? 'Source saved on this device for seven days.' : outcome.message)
      refresh()
      announceChange()
    } catch {
      if (active.current) {
        setFailed(true)
        setMessage('Could not load this source for offline reading. Reopen it and try again.')
      }
    } finally {
      if (active.current) setSaving(false)
    }
  }
  function remove() {
    const outcome = removeOfflineLibrarySource(userId, source.id)
    setFailed(!outcome.ok)
    setMessage(outcome.ok ? 'Offline copy removed. Your library source is unchanged.' : outcome.message)
    refresh()
    announceChange()
  }
  return <div className="grid min-w-0 gap-2">
    <div className="flex min-w-0 flex-wrap gap-2">
      <Button type="button" variant="outline" className="min-h-11" disabled={saving} aria-busy={saving} onClick={save}>{saving ? 'Saving...' : saved ? 'Update offline copy' : 'Save for offline'}</Button>
      {saved && <Button type="button" variant="ghost" className="min-h-11" disabled={saving} onClick={remove}>Remove offline copy</Button>}
    </div>
    <p className="text-sm text-muted-foreground">Only this saved text is copied. Offline copies expire after seven days.</p>
    {message && <p role={failed ? 'alert' : 'status'} className="text-sm wrap-anywhere">{message}</p>}
  </div>
}

export function OfflineLibrary({ userId }: { userId: string }) {
  const { result, refresh } = useCopies(userId)
  const region = useRef<HTMLElement>(null)
  const [message, setMessage] = useState('')
  const [failed, setFailed] = useState(false)
  return <section ref={region} tabIndex={-1} aria-label="Offline library" className="grid min-w-0 gap-5">
    {!result.files.length ? <PageState pose="search" alert={!result.ok}
      title={result.ok ? 'No saved sources' : 'Couldn’t open saved sources'}
      description={result.ok ? 'When you’re online, open a source and choose Save for offline to read it here.' : result.message}
    /> : <div className="space-y-2">
      <h1 className="text-2xl font-semibold tracking-tight">Saved on this device</h1>
      <p className="max-w-prose text-muted-foreground">Copies expire after seven days. Reconnect to update them.</p>
    </div>}
    {message && <p role={failed ? 'alert' : 'status'} className="wrap-anywhere">{message}</p>}
    {result.files.length > 0 && <div className="min-w-0 divide-y rounded-xl border px-4">{result.files.map(file => <article key={file.id} className="min-w-0 py-1">
      <details className="min-w-0">
        <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 py-2 wrap-anywhere focus-visible:outline-2 focus-visible:outline-offset-4">
          <SubjectIcon subject={file.subject} size={26} className="shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="font-medium">{file.title}</span>
            <span className="block text-sm text-muted-foreground">{file.subject}</span>
          </span>
          <DisclosureCaret />
        </summary>
        <p className="mt-2 text-sm text-muted-foreground">Saved {new Date(file.savedAt).toLocaleDateString()}</p>
        <div className="my-4 max-w-prose whitespace-pre-wrap text-base leading-relaxed wrap-anywhere" dir="auto">{file.content}</div>
        <Button type="button" variant="ghost" className="mt-2 min-h-11" aria-label={'Remove offline copy of ' + file.title} onClick={() => {
          const outcome = removeOfflineLibrarySource(userId, file.id)
          setFailed(!outcome.ok)
          setMessage(outcome.ok ? 'Offline copy removed.' : outcome.message)
          refresh()
          announceChange()
          if (outcome.ok) requestAnimationFrame(() => region.current?.focus())
        }}>Remove offline copy</Button>
      </details>
    </article>)}</div>}
  </section>
}
