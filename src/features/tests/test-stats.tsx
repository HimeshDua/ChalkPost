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

export function ApprovedResultsRing({ value, total }: Ratio) {
  if (!total) return null
  return <svg className="class-pass-ring" viewBox="0 0 40 40" aria-hidden="true">
    <circle cx="20" cy="20" r="16" stroke="var(--border)" />
    {value > 0 && <circle cx="20" cy="20" r="16" pathLength="100" className="class-pass-share"
      strokeDasharray={100 * value / total + ' 100'} transform="rotate(-90 20 20)" />}
  </svg>
}

export function RecentScoreBars({ scores }: { scores: readonly { id: string; title: string; marks: number; maximum: number }[] }) {
  const recent = scores.slice(-6)
  if (!recent.length) return null
  const percent = (s: typeof recent[number]) => s.maximum > 0 ? Math.round(100 * s.marks / s.maximum) : 0
  return <svg width={10 * recent.length} height="32" viewBox={`0 0 ${10 * recent.length} 32`}
    role="img" aria-label={'Recent approved scores, oldest first: ' + recent.map(s => s.title + ' ' + percent(s) + '%').join(', ')}>
    {recent.map((s, i) => {
      const h = 30 * percent(s) / 100
      return <g key={s.id}>
        <title>{s.title}: {s.marks} / {s.maximum}</title>
        <rect x={i * 10} y="1" width="7" height="30" rx="2" fill="var(--muted)" />
        <rect x={i * 10} y={31 - h} width="7" height={h} rx="2" fill="var(--link)" />
      </g>
    })}
  </svg>
}
