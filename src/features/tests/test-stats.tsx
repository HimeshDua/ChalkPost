import { Progress } from '../../components/ui/progress'
import './test-stats.css'

type Ratio = { value: number; total: number }

export function TestRing({ value, total }: Ratio) {
  if (!total) return null
  return (
    <svg className="class-pass-ring tc-assigned-ring" viewBox="0 0 40 40" aria-hidden="true">
      <circle cx="20" cy="20" r="16" stroke="var(--color-kumo-warning)" />
      <circle cx="20" cy="20" r="16" pathLength="100" stroke="var(--color-kumo-success)"
        strokeDasharray={100 * value / total + ' 100'} transform="rotate(-90 20 20)" />
    </svg>
  )
}

export function ResultStages({ open, pending, reviewed }: { open: number; pending: number; reviewed: number }) {
  const peak = Math.max(open, pending, reviewed)
  if (!peak) return null
  return (
    <div className="tc-stage-bars" aria-hidden="true">
      {[open, pending, reviewed].map((count, index) => (
        <span key={index} style={{ height: (100 * count / peak) + '%' }} />
      ))}
    </div>
  )
}

export function ResultProgress({ value, total, label }: Ratio & { label: string }) {
  if (!total) return null
  return <Progress className="class-stat-progress" data-complete={value === total} value={value} max={total}
    aria-label={label} aria-valuetext={value + ' of ' + total} />
}
