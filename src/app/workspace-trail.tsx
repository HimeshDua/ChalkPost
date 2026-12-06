import { Fragment } from 'react'
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from '../components/ui/breadcrumb'
import type { Destination } from './destinations'

export function WorkspaceTrail({ parents, title }: { parents: Destination[]; title: string }) {
  return (
    <Breadcrumb className="min-w-0" aria-label="Breadcrumb">
      <BreadcrumbList className="flex-nowrap">
        {parents.map(page => (
          <Fragment key={page.href}>
            <BreadcrumbItem className="min-w-0">
              <BreadcrumbLink href={'#' + page.href} className="min-w-0" title={page.label}>
                <span className="block truncate py-3">{page.label}</span>
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
          </Fragment>
        ))}
        <BreadcrumbItem className="min-w-0">
          <BreadcrumbPage className="min-w-0" title={title}><span className="block truncate font-medium">{title}</span></BreadcrumbPage>
        </BreadcrumbItem>
      </BreadcrumbList>
    </Breadcrumb>
  )
}
