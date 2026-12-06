import { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from '../components/ui/button'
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

export function SaveOfflineSource({ userId, source }: { userId: string; source: OfflineLibrarySource }) {
  const { result, refresh } = useCopies(userId)
  const [message, setMessage] = useState('')
  const [failed, setFailed] = useState(false)
  const saved = result.files.find(file => file.id === source.id)
  if (!offlineClassroomEnabled(userId)) return <p className="text-sm text-muted-foreground">
    To save sources on this personal device, enable offline reading in <a className="underline underline-offset-4" href="#/profile">Profile</a>.
  </p>
  function save() {
    const outcome = saveOfflineLibrarySource(userId, source)
    setFailed(!outcome.ok)
    setMessage(outcome.ok ? 'Source saved on this device for seven days.' : outcome.message)
    refresh()
    announceChange()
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
      <Button type="button" variant="outline" className="min-h-11" onClick={save}>{saved ? 'Update offline copy' : 'Save for offline'}</Button>
      {saved && <Button type="button" variant="ghost" className="min-h-11" onClick={remove}>Remove offline copy</Button>}
    </div>
    <p className="text-sm text-muted-foreground">Only this saved text is copied. Offline copies expire after seven days.</p>
    {message && <p role={failed ? 'alert' : 'status'} className="text-sm wrap-anywhere">{message}</p>}
  </div>
}

export function OfflineLibrary({ userId }: { userId: string }) {
  const { result, refresh } = useCopies(userId)
  const heading = useRef<HTMLHeadingElement>(null)
  const [message, setMessage] = useState('')
  const [failed, setFailed] = useState(false)
  return <section className="grid min-w-0 gap-5">
    <div className="space-y-2">
      <h1 ref={heading} tabIndex={-1} className="text-2xl font-semibold tracking-tight">Offline library</h1>
      <p className="max-w-prose text-muted-foreground">Read copies you saved on this device. They may be out of date and expire after seven days. Reconnect to edit sources or save new copies.</p>
    </div>
    {!result.ok && <p role="status" className="wrap-anywhere">{result.message}</p>}
    {result.ok && !result.files.length && <p className="text-muted-foreground">No sources saved for offline reading. When online, open a saved source and choose Save for offline.</p>}
    {message && <p role={failed ? 'alert' : 'status'} className="wrap-anywhere">{message}</p>}
    <div className="min-w-0 divide-y border-y">{result.files.map(file => <article key={file.id} className="min-w-0 py-4">
      <details className="min-w-0">
        <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 py-2 wrap-anywhere focus-visible:outline-2 focus-visible:outline-offset-4">
          <span className="min-w-0">
            <span className="font-medium">{file.title}</span>
            <span className="ms-2 text-sm text-muted-foreground">{file.subject}</span>
          </span>
          <DisclosureCaret />
        </summary>
        <p className="mt-2 text-sm text-muted-foreground">Saved {new Date(file.savedAt).toLocaleDateString()}</p>
        <div className="my-4 max-w-prose whitespace-pre-wrap text-base leading-relaxed wrap-anywhere" dir="auto">{file.content}</div>
      </details>
      <Button type="button" variant="ghost" className="mt-2 min-h-11" aria-label={'Remove offline copy of ' + file.title} onClick={() => {
        const outcome = removeOfflineLibrarySource(userId, file.id)
        setFailed(!outcome.ok)
        setMessage(outcome.ok ? 'Offline copy removed.' : outcome.message)
        refresh()
        announceChange()
        if (outcome.ok) requestAnimationFrame(() => heading.current?.focus())
      }}>Remove offline copy</Button>
    </article>)}</div>
  </section>
}
