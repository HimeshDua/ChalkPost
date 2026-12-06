import { ArrowLeft } from '../components/icons'
import { Fragment } from 'react'
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from '../components/ui/breadcrumb'
import type { Destination } from './destinations'

export function WorkspaceTrail({ parents, title }: { parents: Destination[]; title: string }) {
  return (
    <Breadcrumb className="min-w-0" aria-label="Breadcrumb">
      <BreadcrumbList className="flex-nowrap">
        {parents.map((page, index) => {
          const nearest = index === parents.length - 1
          return (
            <Fragment key={page.href}>
              <BreadcrumbItem className={nearest ? "min-w-0" : "hidden min-w-0 md:flex"}>
                <BreadcrumbLink href={'#' + page.href} className="flex min-w-10 items-center justify-center truncate py-3 md:min-w-0" title={page.label}>
                  <span className="sr-only md:not-sr-only">{page.label}</span>{nearest && <ArrowLeft size={16} className="md:hidden" />}
                </BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator className="hidden md:block" />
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
