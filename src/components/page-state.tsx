import { WorkspaceHeading } from './workspace-heading'
import type { ReactNode } from 'react'
import { Dot, type DotPose } from './dot'
import './page-state.css'

export function PageState({ title, description, action, pose = 'think', alert = true }: {
  title: string; description: string; action?: ReactNode; pose?: DotPose; alert?: boolean
}) {
  return <section className="page-state">
    <Dot pose={pose} />
    <div role={alert ? 'alert' : undefined}>
      <WorkspaceHeading title={title} />
      <p>{description}</p>
    </div>
    {action && <div className="page-state-actions">{action}</div>}
  </section>
}
