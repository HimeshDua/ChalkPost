import { DisclosureCaret } from '../../components/disclosure-caret'
import { optionLabels, readQuestion } from './question-text'
import { Card } from '../../components/ui/card'
import { Button } from '../../components/ui/button'
import { PrinterIcon } from '@phosphor-icons/react/dist/csr/Printer'
import { createPortal } from 'react-dom'
import { BookOpen } from '../../components/icons'
import { dateLabel, type Test } from '../../domain/classroom'
import './question-paper.css'

export function QuestionPaper({ test, headingId, showAssignedDate = true, formatChoices = false }: { test: Test; headingId: string; showAssignedDate?: boolean; formatChoices?: boolean }) {
  return (
    <Card role="region" aria-labelledby={headingId} className="question-paper min-w-0 self-start gap-0 rounded-lg py-0">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b px-3 py-2.5">
        <h2 id={headingId} className="flex items-center gap-2 text-base font-semibold">
          <BookOpen size={17} className="text-foreground" />
          Test questions
        </h2>
        <div className="question-paper-actions">{showAssignedDate && test.published_at && (
          <time dateTime={test.published_at} className="text-xs text-muted-foreground">
            Assigned {dateLabel(test.published_at)}
          </time>
        )}<Button variant="outline" onClick={() => window.print()} aria-label={'Print question paper: ' + test.title}><PrinterIcon aria-hidden />Print</Button></div>
      </header>
      {test.attempt_count != null && test.attempt_count < test.questions.length && (
        <p className="border-b bg-muted/40 px-3 py-2 text-sm font-medium">
          Attempt any {test.attempt_count} of the following {test.questions.length} questions.
        </p>
      )}
      <ol role="list" className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 divide-y px-3">
        {test.questions.map((question, index) => (
          <li key={index} className="col-span-full grid grid-cols-subgrid items-start py-2">
            <span aria-hidden="true" className="text-sm font-semibold leading-5 text-muted-foreground tabular-nums">
              Q{index + 1}
            </span>
            <div className={`text-sm leading-5 whitespace-pre-wrap wrap-anywhere ${formatChoices ? 'min-w-0' : 'max-w-[70ch]'}`}>
              <span className="sr-only">Question {index + 1}. </span>{formatChoices ? <ReviewQuestion text={question.text} /> : question.text}
            </div>
          </li>
        ))}
      </ol>
      {createPortal(
        <article className="question-paper-print" aria-hidden="true">
          <header><p>ChalkPost · Question paper</p><h1>{test.title}</h1>
            <p>{test.subject} · {test.max_marks} total marks{test.published_at ? ' · ' + dateLabel(test.published_at) : ''}</p>
          </header>
          <div className="question-paper-name">Name: ______________________________ <span>Class: __________________</span></div>
          {test.attempt_count != null && test.attempt_count < test.questions.length && <p className="question-paper-instructions">Attempt any {test.attempt_count} of the following {test.questions.length} questions.</p>}
          <ol>{test.questions.map((question, index) => <li key={index}><strong>Q{index + 1}</strong><p>{question.text}</p></li>)}</ol>
        </article>, document.body,
      )}
    </Card>
  )
}

function ReviewQuestion({ text }: { text: string }) {
  const question = readQuestion(text)
  if (!question.options) return <span className="block max-w-[70ch] font-medium">{text}</span>
  return (
    <details className="tc-choices">
      <summary className="flex cursor-pointer items-start justify-between gap-3 rounded-sm font-medium">
        <span className="min-w-0 max-w-[70ch]">{question.text}<span className="sr-only">, answer choices</span></span>
        <DisclosureCaret size={18} className="mt-0.5 text-muted-foreground" />
      </summary>
      <span className="mt-2 grid gap-1.5">
        {question.options.map((option, index) => (
          <span key={optionLabels[index]} className="flex items-baseline gap-2">
            <span className="w-5 shrink-0 rounded border text-center text-xs leading-5 text-muted-foreground">{optionLabels[index]}</span>
            <span className="min-w-0">{option}</span>
          </span>
        ))}
      </span>
    </details>
  )
}
