import { classEmblemFor } from '../domain/class-avatar'
import { cn } from '../lib/utils'

export function ClassAvatar({ classId, avatarKey, className }: { classId: string; avatarKey?: string | null; className?: string }) {
  return (
    <img alt="" draggable={false} width={32} height={32}
      src={'/class-emblems/' + classEmblemFor(classId, avatarKey) + '.svg'}
      className={cn('roster-avatar size-8 shrink-0 rounded-full', className)} />
  )
}
