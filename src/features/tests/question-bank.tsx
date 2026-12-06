import { useEffect, useRef, useState } from 'react'
import type { Test, TestSummary } from '../../domain/classroom'
import { matchingSubject } from '../../domain/subjects'
import { errorMessage, type Backend } from '../../data/backend'

type Paper = Pick<Test, 'id' | 'title' | 'subject' | 'questions'>
import { savedQuestionBank } from './saved-question-bank'
import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/input'
import { CheckOption, Notice } from '../../components/classroom'
import { SubjectIcon } from '../../components/subject-icon'
import { MagnifyingGlassIcon } from '@phosphor-icons/react'
import { Dialog, DialogClose, DialogContent, DialogTitle, DialogDescription, DialogTrigger } from '../../components/ui/dialog'
import { readQuestion } from './question-text'
import { LoadingRegion, LoadingRows } from '../../components/loading-layout'
import './question-bank.css'

type Props = {
  client: Backend
  tests: TestSummary[]
  subject: string
  existing: string[]
  remaining: number
  disabled: boolean
  onAdd: (questions: string[]) => void
}

export function QuestionBank({ client, tests, subject, existing, remaining, disabled, onAdd }: Props) {
  const results = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [chosen, setChosen] = useState<string[]>([])
  const [loaded, setLoaded] = useState<{ client: Backend; ids: string; papers: Paper[] } | null>(null)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const ids = open ? tests.filter(t => (matchingSubject(t.subject) ?? t.subject) === subject)
    .map(t => t.id).join(',') : ''
  const papers = loaded?.client === client && loaded.ids === ids ? loaded.papers : null
  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    setLoaded(null)
    setError('')
    setChosen([])
    async function load() {
      const ordered = ids ? ids.split(',') : []
      const rows = new Map<string, Paper>()
      // Bound URL size and retain the newest-first order of the library.
      for (let i = 0; i < ordered.length; i += 50) {
        const { data, error } = await client.from('tests').select('id,title,subject,questions')
          .in('id', ordered.slice(i, i + 50)).abortSignal(controller.signal)
        if (controller.signal.aborted) return
        if (error) throw error
        for (const row of data) rows.set(row.id, row)
      }
      if (!controller.signal.aborted) setLoaded({ client, ids, papers: ordered.flatMap(id => rows.get(id) ?? []) })
    }
    void load().catch(cause => {
      if (!controller.signal.aborted) setError(errorMessage(cause))
    })
    return () => controller.abort()
  }, [client, open, ids, retry])
  const available = savedQuestionBank(papers ?? [], subject, existing)
  const matches = available.filter(item => (item.text + ' ' + item.title).toLowerCase().includes(query.trim().toLowerCase()))
  return (
    <Dialog open={open} onOpenChange={next => {
      if (next) {
        setLoaded(null)
        setChosen([])
        setQuery('')
        setError('')
      }
      setOpen(next)
    }}>
      <DialogTrigger
        disabled={disabled || !subject || remaining < 1}
        render={<Button type="button" variant="outline" />}
      >
        Question bank
      </DialogTrigger>
      <DialogContent className="bank-dialog min-w-0 gap-0 rounded-xl bg-muted p-1 sm:max-w-xl">
        <div className="flex min-w-0 items-center gap-3 px-3 py-3 pr-12">
          <SubjectIcon subject={subject} size={38} />
          <div className="min-w-0">
            <DialogTitle className="text-base font-semibold leading-snug">Question bank</DialogTitle>
            <DialogDescription className="mt-0.5 text-[0.8125rem] wrap-anywhere">
              {subject} &middot; Questions already in this test are hidden.
            </DialogDescription>
          </div>
        </div>
        <div className="bank-panel">
          <div className="relative m-3 sm:m-4">
            <MagnifyingGlassIcon aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              aria-label="Search saved questions"
              placeholder="Search questions or test titles"
              className="pl-9 max-sm:min-h-11 max-sm:text-base"
              value={query}
              onChange={event => {
                setQuery(event.target.value)
                results.current?.scrollTo({ top: 0 })
              }}
            />
          </div>
          <div ref={results} className="bank-results" role="group" aria-label="Saved questions">
            {error ? (
              <Notice error>
                <div className="flex min-w-0 flex-wrap items-center gap-3">
                  <p className="min-w-0 flex-1 wrap-anywhere">Could not load saved questions. {error}</p>
                  <Button type="button" variant="outline" onClick={() => setRetry(n => n + 1)}>Try again</Button>
                </div>
              </Notice>
            ) : !papers ? (
              <LoadingRegion label="Loading saved questions..."><LoadingRows count={4} /></LoadingRegion>
            ) : matches.length ? matches.map(item => {
              const question = readQuestion(item.text)
              const selected = chosen.includes(item.text)
              return (
                <CheckOption
                  key={item.text}
                  checked={selected}
                  isDisabled={!selected && chosen.length >= remaining}
                  onChange={yes => setChosen(current => yes ? [...current, item.text] : current.filter(text => text !== item.text))}
                >
                  <span className="grid min-w-0 gap-1.5 wrap-anywhere">
                    <span className="whitespace-pre-wrap text-sm font-medium leading-5">{question.text}</span>
                    {question.options && (
                      <span className="grid gap-1 text-[0.8125rem] font-normal leading-5 text-muted-foreground">
                        {question.options.map((option, index) => (
                          <span key={index} className="flex gap-2">
                            <span>{String.fromCharCode(65 + index)}.</span>
                            <span className="min-w-0 whitespace-pre-wrap">{option}</span>
                          </span>
                        ))}
                      </span>
                    )}
                    <span className="text-xs font-normal leading-5 text-muted-foreground">From {item.title}</span>
                  </span>
                </CheckOption>
              )
            }) : (
              <div className="py-5 text-center text-sm text-muted-foreground">
                {query.trim() ? (
                  <>
                    <p>No matching questions.</p>
                    <Button type="button" variant="link" onClick={() => setQuery('')}>Clear search</Button>
                  </>
                ) : <p>No other saved questions are available for this subject.</p>}
              </div>
            )}
          </div>
          <div className="border-t bg-muted/20 px-3 py-3 sm:px-4">
            <div role="status" className="text-xs leading-5 text-muted-foreground">
              {chosen.length >= remaining && (
                <p className="mb-2">Question limit reached. Deselect a question to choose another.</p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3 [&_button]:h-auto [&_button]:min-h-11 [&_button]:whitespace-normal [&_button]:px-2">
              <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
              <Button
                type="button"
                disabled={!papers || Boolean(error) || !chosen.length || chosen.length > remaining}
                onClick={() => {
                  onAdd(available.filter(item => chosen.includes(item.text)).map(item => item.text))
                  setOpen(false)
                }}
              >
                {chosen.length ? `Add ${chosen.length} ${chosen.length === 1 ? 'question' : 'questions'}` : 'Add questions'}
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
