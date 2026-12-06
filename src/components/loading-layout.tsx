import type { ReactNode } from 'react'
import { Skeleton } from './ui/skeleton'

export function LoadingRegion({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return <div role="status" className={className}>
    <span className="sr-only">{label}</span>
    <div aria-hidden="true">{children}</div>
  </div>
}

export function LoadingRows({ count = 3, avatar = false }: { count?: number; avatar?: boolean }) {
  return <div aria-hidden="true" className="divide-y divide-border">
    {Array.from({ length: count }, (_, i) => <div key={i} className="flex min-h-14 items-center gap-3 py-3">
      {avatar && <Skeleton className="size-8 shrink-0 rounded-full" />}
      <div className="min-w-0 flex-1 space-y-2">
        <Skeleton className={i % 2 ? 'h-3 w-2/5 max-w-44' : 'h-3 w-1/2 max-w-52'} />
        <Skeleton className="h-2.5 w-1/3 max-w-32" />
      </div>
      <Skeleton className="h-3 w-8 shrink-0" />
    </div>)}
  </div>
}
