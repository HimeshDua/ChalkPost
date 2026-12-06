import type { ReactNode } from 'react'
import { Skeleton } from '../components/ui/skeleton'
import { LoadingRegion, LoadingRows } from '../components/loading-layout'
import { workspaceLayout } from './workspace-load-state'

function Panel({ children }: { children: ReactNode }) {
  return <div className="min-w-0 space-y-4 rounded-xl border bg-card p-4">{children}</div>
}
function Fields() {
  return <>{[0, 1].map(i => <div key={i} className="space-y-2">
    <Skeleton className="h-3 w-20" /><Skeleton className="h-10 w-full" />
  </div>)}</>
}
function Metrics() {
  return <div className="grid grid-cols-3 gap-3 rounded-xl border bg-card p-4">
    {[0, 1, 2].map(i => <div className="min-w-0 space-y-2" key={i}>
      <Skeleton className="h-3 w-4/5 max-w-24" /><Skeleton className="h-6 w-10" />
    </div>)}
  </div>
}

export function WorkspaceSkeleton({ route }: { route: string }) {
  const layout = workspaceLayout(route)
  const title = route === '/my-progress' ? null : <Skeleton className="h-6 w-2/5 max-w-44" />
  const list = <Panel><Skeleton className="h-9 w-full max-w-80" /><LoadingRows /></Panel>
  let body: ReactNode
  switch (layout) {
    case 'classes':
      body = <div className="grid gap-4 @2xl:grid-cols-2">{[0, 1].map(i =>
        <Panel key={i}><Skeleton className="size-9 rounded-full" /><Skeleton className="h-4 w-24" /><Metrics /></Panel>)}</div>
      break
    case 'editor':
      body = <div className="grid items-start gap-4 @3xl:grid-cols-[2fr_1fr]"><Panel><Fields /><Skeleton className="h-20" /></Panel><Panel><Fields /></Panel></div>
      break
    case 'profile':
      body = <Panel><Skeleton className="size-12 rounded-full" /><Fields /><div className="flex flex-wrap gap-4">{[0,1,2,3,4,5].map(i => <Skeleton key={i} className="size-12 rounded-full" />)}</div></Panel>
      break
    case 'library':
      body = <div className="grid items-start gap-5 @3xl:grid-cols-[12rem_1fr]"><div><Skeleton className="h-10" /><div className="hidden @3xl:block"><LoadingRows count={4} /></div></div>{list}</div>
      break
    case 'providers':
      body = <Panel><LoadingRows avatar count={4} /></Panel>
      break
    case 'submission':
      body = <Panel><Skeleton className="h-5 w-28" /><Fields /></Panel>
      break
    case 'progress':
      body = <>
        <div className="@container">
          {route === '/my-progress' && (
            <div className="flex items-center justify-between gap-4 rounded-xl border p-4 @min-[37rem]:hidden">
              <div className="min-w-0 space-y-2"><Skeleton className="h-4 w-24" /><Skeleton className="h-3 w-40 max-w-full" /></div>
              <Skeleton className="h-10 w-9 shrink-0" />
            </div>
          )}
          <div className={route === '/my-progress' ? 'hidden gap-2 @min-[37rem]:grid @min-[37rem]:grid-cols-3' : 'grid gap-2 @min-[37rem]:grid-cols-3'}>
            {[0, 1, 2].map(i => (
              <div key={i} className="flex items-center justify-between gap-3 rounded-xl border p-4 @min-[37rem]:flex-col @min-[37rem]:items-start">
                <Skeleton className="h-4 w-24" /><Skeleton className="h-6 w-14" />
              </div>
            ))}
          </div>
        </div>
        <Panel>
          <div className="flex gap-4"><Skeleton className="h-5 w-24" /><Skeleton className="h-5 w-20" /></div>
          <Skeleton className="h-9 w-full max-w-80" />
          <LoadingRows avatar />
        </Panel>
      </>
      break
    case 'metrics':
      body = route === '/my-tests' ? <>
        <div className="hidden md:block"><Metrics /></div>
        <div className="flex items-center gap-3 rounded-xl border p-3 md:hidden">
          <Skeleton className="size-10 shrink-0" />
          <div className="space-y-2"><Skeleton className="h-4 w-32" /><Skeleton className="h-3 w-24" /></div>
        </div>
        <div className="md:hidden"><Panel>
          <div className="flex gap-2">{[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-8 w-14" />)}</div>
          <Skeleton className="h-9 w-full" /><LoadingRows avatar />
        </Panel></div>
        <div className="hidden md:block">{list}</div>
      </> : <><Metrics />{list}</>
      break
    default:
      body = list
  }
  return <LoadingRegion label="Loading page"><div className="space-y-5">{route === '/my-tests' ? <div className="hidden md:block">{title}</div> : title}{body}</div></LoadingRegion>
}
