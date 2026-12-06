const pageSize = 10

export function paginate<T>(items: readonly T[], page: number) {
  const total = items.length
  const pageCount = Math.max(1, Math.ceil(total / pageSize))
  const currentPage = Math.min(pageCount, Math.max(1, Math.trunc(page) || 1))
  const offset = (currentPage - 1) * pageSize
  const rows = items.slice(offset, offset + pageSize)

  return {
    rows,
    total,
    page: currentPage,
    pageCount,
    start: rows.length ? offset + 1 : 0,
    end: offset + rows.length,
  }
}
