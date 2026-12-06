export type ChipTone = 'neutral' | 'info' | 'success' | 'attention' | 'review'

export function Chip({ label, tone = 'neutral' }: { label: string; tone?: ChipTone }) {
  return <span data-slot="chip" data-tone={tone} className="cp-label cp-label-muted">{label}</span>
}

export function GradeChip({ grade, label = grade, className = '' }: { grade: string; label?: string; className?: string }) {
  return <span data-slot="chip" data-grade={grade[0]} className={`cp-label cp-label-muted ${className}`}>{label}</span>
}
