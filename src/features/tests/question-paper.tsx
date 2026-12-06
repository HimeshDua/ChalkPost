import { DisclosureCaret } from '../../components/disclosure-caret'
import { optionLabels, readQuestion } from './question-text'
import { Card } from '../../components/ui/card'
import { ExportMenu } from './export-menu'
import { questionCsv, questionDocument } from './question-export'
import { BookOpen } from '../../components/icons'
import type { Test } from '../../domain/classroom'
import './question-paper.css'
import './student-question-paper.css'

export function QuestionPaper({ test, headingId }: { test: Test; headingId: string }) {
  return (
    <Card role="region" aria-labelledby={headingId} className="question-paper self-start gap-0">
      <header>
        <h2 id={headingId} className="flex items-center gap-2 text-base font-semibold">
          <BookOpen size={17} className="text-foreground" />
          Test questions
        </h2>
        <ExportMenu label="question paper" title={test.title} suffix="questions"
          disabled={!test.questions.length}
          csv={() => questionCsv(test)}
          pdf={async () => (await import('./results-pdf')).pdfBlob(questionDocument(test))} />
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
            <div className="min-w-0 text-sm whitespace-pre-wrap wrap-anywhere">
              <PaperQuestion text={question.text} number={index + 1} />
            </div>
          </li>
        ))}
      </ol>
    </Card>
  )
}

function PaperQuestion({ text, number }: { text: string; number: number }) {
  const question = readQuestion(text)
  const label = <span className="sr-only">Question {number}. </span>
  if (!question.options) return <span className="block max-w-[70ch] font-medium">{label}{text}</span>
  return (
    <details className="tc-choices">
      <summary className="flex cursor-pointer items-start justify-between gap-3 rounded-sm font-medium">
        <span className="min-w-0 max-w-[70ch]">{label}{question.text}<span className="sr-only">, answer choices</span></span>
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
