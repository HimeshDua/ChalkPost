export type ActivityCounts = { open: number; pending: number; results: number }

// Lead with work the student can do now. Only published, non-absent assignments count.
export function nextTestActivity({ open, pending, results }: ActivityCounts) {
  if (open) return {
    view: 'open' as const, count: open, label: 'Awaiting your marks',
    detail: [pending && `${pending} in review`, results && `${results} approved`].filter(Boolean).join(' · ') || 'Ready to enter marks',
  }
  if (pending) return {
    view: 'pending' as const, count: pending, label: 'In review',
    detail: 'Waiting for teacher approval',
  }
  if (results) return {
    view: 'results' as const, count: results, label: results === 1 ? 'Approved result' : 'Approved results',
    detail: 'View your marks and grades',
  }
  return null
}
