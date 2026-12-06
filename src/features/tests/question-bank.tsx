import { useState } from 'react'
import type { Test } from '../../domain/classroom'
import { savedQuestionBank } from './saved-question-bank'
import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/input'
import { CheckOption } from '../../components/classroom'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '../../components/ui/dialog'
import { readQuestion } from './question-text'

type Props = {
  tests: Test[]
  subject: string
  existing: string[]
  remaining: number
  disabled: boolean
  onAdd: (questions: string[]) => void
}

export function QuestionBank({ tests, subject, existing, remaining, disabled, onAdd }: Props) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [chosen, setChosen] = useState<string[]>([])
  const available = savedQuestionBank(tests, subject, existing)
  const matches = available.filter(item => (item.text + ' ' + item.title).toLowerCase().includes(query.trim().toLowerCase()))
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button
        type="button"
        variant="outline"
        disabled={disabled || !subject || remaining < 1}
        onClick={() => { setChosen([]); setQuery(''); setOpen(true) }}
      >
        Question bank
      </Button>
      <DialogContent className="max-h-[85dvh] min-w-0 overflow-y-auto overscroll-contain sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Question bank</DialogTitle>
          <DialogDescription>
            Reuse {subject} questions from your saved tests. Existing questions are excluded.
          </DialogDescription>
        </DialogHeader>
        <Input
          type="search"
          aria-label="Search saved questions"
          placeholder="Search questions or test titles"
          value={query}
          onChange={event => setQuery(event.target.value)}
        />
        <div className="grid min-w-0 gap-4 [&>[data-slot=field]]:items-start [&_[role=checkbox]]:mt-1">
          {matches.length ? matches.map(item => {
            const question = readQuestion(item.text)
            return (
              <CheckOption
                key={item.text}
                checked={chosen.includes(item.text)}
                isDisabled={!chosen.includes(item.text) && chosen.length >= remaining}
                onChange={yes => setChosen(current => yes ? [...current, item.text] : current.filter(text => text !== item.text))}
              >
                <span className="grid min-w-0 gap-1 wrap-anywhere">
                  <span className="whitespace-pre-wrap leading-relaxed">{question.text}</span>
                  {question.options && (
                    <span className="whitespace-pre-wrap text-sm text-muted-foreground">
                      {question.options.map((option, index) => `${String.fromCharCode(65 + index)}. ${option}`).join('\n')}
                    </span>
                  )}
                  <span className="text-xs text-muted-foreground">{item.title}</span>
                </span>
              </CheckOption>
            )
          }) : (
            <p className="text-sm text-muted-foreground">
              {available.length ? 'No matching questions. Try another search.' : 'No saved questions to reuse for this subject yet.'}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button
            type="button"
            disabled={!chosen.length || chosen.length > remaining}
            onClick={() => {
              onAdd(available.filter(item => chosen.includes(item.text)).map(item => item.text))
              setOpen(false)
            }}
          >
            Add selected ({chosen.length})
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
