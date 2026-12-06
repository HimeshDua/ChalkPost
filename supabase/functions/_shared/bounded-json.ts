export class PublicError extends Error {
  status: number
  constructor(message: string, status: number) { super(message); this.status = status }
}

export async function boundedJson(message: Request | Response, maximum: number): Promise<unknown> {
  const reader = message.body?.getReader()
  if (!reader) throw new PublicError('The request or response is empty.', 400)
  const chunks: Uint8Array[] = []
  let length = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      length += value.length
      if (length > maximum) {
        await reader.cancel()
        throw new PublicError('The request or response exceeds the size limit.', 413)
      }
      chunks.push(value)
    }
  } finally { reader.releaseLock() }
  const bytes = new Uint8Array(length)
  let offset = 0
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length }
  return JSON.parse(new TextDecoder().decode(bytes))
}
