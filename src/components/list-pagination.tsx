import { CaretLeftIcon } from '@phosphor-icons/react/dist/csr/CaretLeft'
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight'
import type { paginate } from '../lib/paginate'
import { Button } from './ui/button'

export function ListPagination({ result, item, onChange }: {
  result: ReturnType<typeof paginate>
  item: 'student' | 'test'
  onChange: (page: number) => void
}) {
  const noun = result.total === 1 ? item : item + 's'
  return (
    <div className={result.total ? 'list-pagination' : 'sr-only'}>
      <span role="status">
        {result.total ? `${result.start}–${result.end} of ${result.total} ${noun}` : `No matching ${noun}`}
      </span>
      {result.pageCount > 1 && (
        <nav aria-label={item + ' pages'} className="flex items-center gap-2">
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Previous page"
            focusableWhenDisabled
            disabled={result.page <= 1}
            onClick={() => onChange(result.page - 1)}
          >
            <CaretLeftIcon aria-hidden="true" />
          </Button>
          <span>Page {result.page} of {result.pageCount}</span>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Next page"
            focusableWhenDisabled
            disabled={result.page >= result.pageCount}
            onClick={() => onChange(result.page + 1)}
          >
            <CaretRightIcon aria-hidden="true" />
          </Button>
        </nav>
      )}
    </div>
  )
}
