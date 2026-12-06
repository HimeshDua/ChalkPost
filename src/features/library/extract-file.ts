import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { libraryLimit } from './validation'

export async function extractFile(
  file: File,
  progress: (message: string) => void,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted()
  if (!file.size) throw new Error('This file is empty. Choose a file that contains text.')
  if (file.size > libraryLimit) throw new Error('Choose a file smaller than 10 MB.')
  const extension = file.name.split('.').pop()?.toLowerCase()
  if (extension === 'txt' || extension === 'md' || extension === 'markdown') {
    const text = await file.text()
    if (text.includes('\u0000'))
      throw new Error(
        'This file does not look like plain text. Save it as UTF-8 text and try again.',
      )
    signal?.throwIfAborted()
    return text.replace(/^\uFEFF/, '')
  }
  if (extension !== 'pdf') throw new Error('Choose a PDF, TXT or Markdown file.')
  progress('Opening PDF…')
  const pdf = await import('pdfjs-dist')
  pdf.GlobalWorkerOptions.workerSrc = workerUrl
  signal?.throwIfAborted()
  const task = pdf.getDocument({ data: new Uint8Array(await file.arrayBuffer()), enableXfa: false })
  const cancel = () => {
    void task.destroy()
  }
  signal?.addEventListener('abort', cancel, { once: true })
  try {
    const document = await task.promise
    const pages: string[] = []
    let size = 0
    for (let number = 1; number <= document.numPages; number++) {
      signal?.throwIfAborted()
      progress(`Reading page ${number} of ${document.numPages}…`)
      const page = await document.getPage(number)
      const content = await page.getTextContent()
      const text = content.items
        .map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : ''))
        .join('')
      size += text.length
      if (size > libraryLimit)
        throw new Error('The extracted PDF text is too large. Split the PDF into smaller parts.')
      pages.push(text)
      page.cleanup()
    }
    const text = pages.join('\n\n').trim()
    if (!text)
      throw new Error(
        'This PDF has no selectable text. Use a text-based PDF or paste text after scanning it with OCR.',
      )
    return text
  } catch (error) {
    if (signal?.aborted) throw new Error('Import cancelled. Your previous text is unchanged.')
    if (
      error instanceof Error &&
      (error.name === 'PasswordException' || error.name === 'InvalidPDFException')
    ) {
      throw new Error('This PDF is locked or unreadable. Save an unlocked copy and try again.')
    }
    throw error
  } finally {
    signal?.removeEventListener('abort', cancel)
    await task.destroy()
  }
}
