import { Mascot } from '../../components/mascots'
import { UserCircleIcon } from '@phosphor-icons/react/dist/csr/UserCircle'
import { studentPath } from '../classes/student-record'
import { buttonVariants } from '../../components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '../../components/ui/tooltip'

export function StudentProfileLink({ studentId, name, showName = false, avatar }: {
  studentId: string
  name: string
  showName?: boolean
  avatar?: string
}) {
  const label = `View ${name}’s profile (opens in a new tab)`
  return (
    <Tooltip>
      <TooltipTrigger
        render={<a href={'#' + studentPath(studentId)} target="_blank" rel="noopener" aria-label={label} />}
        className={avatar !== undefined && !showName ? 'inline-grid size-10 shrink-0 place-items-center rounded-full hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring' : buttonVariants({ variant: 'outline', size: showName ? 'sm' : 'icon-sm' }) + ' max-w-full whitespace-normal text-left'}
      >
        {avatar !== undefined ? <Mascot variant={avatar} size={showName ? 22 : 32} /> : <UserCircleIcon aria-hidden="true" className="size-4 shrink-0" />}
        {showName && <span className="min-w-0 wrap-anywhere">{name}</span>}
      </TooltipTrigger>
      <TooltipContent>View profile · Opens in a new tab</TooltipContent>
    </Tooltip>
  )
}
