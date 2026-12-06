import type { ReactNode } from 'react'
import { Dot, type DotPose } from './dot'
import './page-state.css'

export function PageState({ title, description, action, pose = 'think', alert = true }: {
  title: string; description: string; action?: ReactNode; pose?: DotPose; alert?: boolean
}) {
  return <section className="page-state">
    <Dot pose={pose} />
    <div role={alert ? 'alert' : undefined}>
      <h1>{title}</h1>
      <p>{description}</p>
    </div>
    {action && <div className="page-state-actions">{action}</div>}
  </section>
}
