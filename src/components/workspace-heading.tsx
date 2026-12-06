import { createContext, useContext } from 'react'

export const WorkspaceTitleContext = createContext<string | null>(null)

export function WorkspaceHeading({ title, className }: { title: string; className?: string }) {
  const workspaceTitle = useContext(WorkspaceTitleContext)
  return <h1 className={workspaceTitle === title ? 'sr-only' : className}>{title}</h1>
}
