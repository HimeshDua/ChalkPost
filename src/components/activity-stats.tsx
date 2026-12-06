import { ClipboardTextIcon, PencilSimpleIcon, TrayIcon, UsersIcon } from '@phosphor-icons/react'
import './activity-stats.css'

const metrics = {
  students: { label: 'Students', icon: UsersIcon },
  assigned: { label: 'Assigned tests', icon: ClipboardTextIcon },
  review: { label: 'Marks to review', icon: TrayIcon },
  drafts: { label: 'Drafts', icon: PencilSimpleIcon },
}

type Metric = keyof typeof metrics

export function ActivityStats({ label, items }: {
  label: string
  items: [Metric, number][]
}) {
  return (
    <dl className="metric-strip activity-stats" aria-label={label}>
      {items.map(([key, count]) => {
        const { label: name, icon: Icon } = metrics[key]
        return (
          <div key={key} data-metric={key}>
            <dt>
              <span aria-hidden="true"><Icon size={20} /></span>
              {name}
            </dt>
            <dd data-pending={key === 'review' && count > 0}>{count}</dd>
          </div>
        )
      })}
    </dl>
  )
}
