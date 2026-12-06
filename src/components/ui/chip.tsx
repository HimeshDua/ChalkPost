import { cn } from 'cn'

export type ChipTone = 'neutral' | 'info' | 'success' | 'attention' | 'review'

export function Chip({ label, tone = 'neutral' }: { label: string; tone?: ChipTone }) {
  return <span data-slot="chip" data-tone={tone} className="cp-label cp-label-muted">{label}</span>
}

export function GradeChip({ grade, label = grade, size = 'default', className = '' }: {
  grade: string; label?: string; size?: 'default' | 'summary'; className?: string
}) {
  const sizing = size === 'summary' ? 'px-2 text-lg leading-6 font-semibold' : ''
  return <span data-slot="chip" data-grade={grade[0]} className={cn('cp-label cp-label-muted', sizing, className)}>{label}</span>
}
