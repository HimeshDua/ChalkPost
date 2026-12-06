import { Component, type ReactNode } from 'react'
import { PageState } from '../components/page-state'
import { Button } from '../components/ui/button'

export class AppErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return <main className="px-5">
      <PageState title="This page couldn’t open" description="Reload ChalkPost to try again. If the problem continues, return to your workspace."
        action={<>
          <Button onClick={() => window.location.reload()}>Reload page</Button>
          <Button variant="outline" onClick={() => {
            window.location.hash = '/'
            this.setState({ failed: false })
          }}>Go to workspace</Button>
        </>} />
    </main>
  }
}
