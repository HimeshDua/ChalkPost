import { Fragment } from 'react'
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from '../components/ui/breadcrumb'
import type { Destination } from './destinations'

export function WorkspaceTrail({ parents, title }: { parents: Destination[]; title: string }) {
  return (
    <Breadcrumb className="min-w-0 border-l pl-3" aria-label="Breadcrumb">
      <BreadcrumbList className="flex-nowrap">
        {parents.map((page, index) => {
          const hide = index < parents.length - 1
          return (
            <Fragment key={page.href}>
              <BreadcrumbItem className={hide ? 'hidden min-w-0 sm:flex' : 'min-w-0'}>
                <BreadcrumbLink href={'#' + page.href} className="block truncate py-3" title={page.label}>
                  {page.label}
                </BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator className={hide ? 'hidden sm:block' : undefined} />
            </Fragment>
          )
        })}
        <BreadcrumbItem className="min-w-0">
          <BreadcrumbPage className="truncate font-medium" title={title}>{title}</BreadcrumbPage>
        </BreadcrumbItem>
      </BreadcrumbList>
    </Breadcrumb>
  )
}
