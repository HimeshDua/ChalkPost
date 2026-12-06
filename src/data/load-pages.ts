// Use a stable, unique order. Keep the page size below the API row limit.
export async function loadPages<Row>(
  query: (
    from: number,
    to: number,
  ) => PromiseLike<{
    data: Row[] | null
    error: unknown
  }>,
  signal?: AbortSignal,
) {
  const size = 500
  const rows: Row[] = []
  for (let from = 0; ; from += size) {
    signal?.throwIfAborted()
    const { data, error } = await query(from, from + size - 1)
    signal?.throwIfAborted()
    if (error) throw error
    rows.push(...(data ?? []))
    if (!data || data.length < size) return rows
  }
}
