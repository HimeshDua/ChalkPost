import { GradeChip } from '../../components/ui/chip'
import { SubjectLabel } from '../../components/subject-icon'
import { useId, useState } from 'react'
import { CaretLeftIcon } from '@phosphor-icons/react/dist/csr/CaretLeft'
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight'
import { ChartLineUpIcon } from '@phosphor-icons/react/dist/csr/ChartLineUp'
import { Button } from '../../components/ui/button'
import { Card } from '../../components/ui/card'
import { dateLabel, gradeResult } from '../../domain/classroom'
import { aggregateGrades, scoresBySubject } from './student-record'
import './student-charts.css'

type Score = {
  id: string
  title: string
  subject: string
  date: string
  marks: number
  maximum: number
  href: string
}

const shortDate = new Intl.DateTimeFormat('en-PK', { day: 'numeric', month: 'short' })
function dateText(date: string, short = false) {
  return Number.isNaN(Date.parse(date)) ? 'Date unavailable' : short ? shortDate.format(new Date(date)) : dateLabel(date)
}

const windowSize = 4

function Trend({ scores }: { scores: Score[] }) {
  const id = useId()
  const [page, setPage] = useState(0)
  const [selected, setSelected] = useState<string>()
  const last = Math.max(0, scores.length - windowSize)
  const oldestPage = Math.ceil(last / (windowSize - 1))
  const currentPage = Math.min(page, oldestPage)
  const start = Math.max(0, last - currentPage * (windowSize - 1))
  const rows = scores.slice(start, start + windowSize)
  const points = rows.map((score, index) => {
    const result = gradeResult(score.marks, score.maximum)
    return { ...score, ...result, x: 100 * index / Math.max(1, rows.length - 1), y: 100 - result.percentage }
  })
  const current = points.find(p => p.id === selected) ?? points[points.length - 1]
  const dates = points.map(p => dateText(p.date, true))
  const repeatedDates = new Set(dates).size !== dates.length
  const line = points.map(p => p.x + ',' + p.y).join(' ')
  function move(direction: number) {
    setPage(Math.max(0, Math.min(oldestPage, currentPage + direction)))
    setSelected(undefined)
  }

  return (
    <div>

        {last > 0 && (
          <div className="record-pager">
            <small>{start + 1}Ã¢â‚¬â€œ{start + rows.length} of {scores.length}</small>
            <Button variant="outline" size="icon-sm" focusableWhenDisabled aria-label="Earlier tests" disabled={!start} onClick={() => move(1)}>
              <CaretLeftIcon aria-hidden />
            </Button>
            <Button variant="outline" size="icon-sm" focusableWhenDisabled aria-label="Later tests" disabled={start === last} onClick={() => move(-1)}>
              <CaretRightIcon aria-hidden />
            </Button>
          </div>
        )}

      {points.length > 1 && (
        <div className="record-plot" role="group" aria-label="Approved scores in test date order">
          {[0, 50, 100].map(n => (
            <span key={n} className="record-gridline" aria-hidden="true" style={{ top: (100 - n) + '%' }}><span>{n}%</span></span>
          ))}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id={id + '-fill'} x1="0" y1="0" x2="0" y2="100%">
                <stop stopColor="currentColor" stopOpacity=".17" />
                <stop offset="1" stopColor="currentColor" stopOpacity=".01" />
              </linearGradient>
            </defs>
            <polygon points={'0,100 ' + line + ' 100,100'} fill={'url(#' + id + '-fill)'} />
            <polyline points={line} fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </svg>
          {points.map((p, index) => (
            <div key={p.id} className="record-sample" style={{ left: p.x + '%' }}>
              <button type="button" style={{ top: p.y + '%' }} aria-pressed={p.id === current.id}
                aria-label={p.title + ', ' + dateText(p.date) + ', ' + p.percentage + '%'}
                onClick={() => setSelected(p.id)} onFocus={() => setSelected(p.id)}
                title={p.title + ' Ã‚· ' + p.percentage + '%'}>
                <span />
              </button>
              <small>{repeatedDates ? p.title : dates[index]}</small>
            </div>
          ))}
        </div>
      )}
      <div aria-live="polite" aria-atomic="true" className="record-selected">
        <a href={current.href}>
          <div><strong>{current.title}</strong><small>{dateText(current.date)} Ã‚· {current.marks} / {current.maximum} marks</small></div>
          <b>{current.percentage}%</b><CaretRightIcon aria-hidden />
        </a>
      </div>
    </div>
  )
}

export function StudentCharts({ scores }: { scores: Score[] }) {
  const id = useId()
  const [view, setView] = useState('Tests')
  const valid = scores.filter(s => Number.isFinite(s.maximum) && s.maximum > 0 && Number.isFinite(s.marks) && s.marks >= 0)
  if (!valid.length) return null
  const mode = valid.length < 2 ? 'Tests' : view
  const recent = valid.slice(-4).reverse()
  return (
    <Card className="record-chart" role="region" aria-labelledby={id}>
      <header>
        <h2 id={id}><ChartLineUpIcon aria-hidden />Performance</h2>
        {valid.length > 1 && <div className="record-switch" role="group" aria-label="Performance view">
          {['Tests', 'Subjects', 'Trend'].map(label => (
            <button key={label} type="button" aria-pressed={mode === label} onClick={() => setView(label)}>
              {label}
            </button>
          ))}
        </div>}
      </header>
      {mode === 'Trend' ? <Trend scores={valid} /> : mode === 'Tests' ? (
        <div className="record-bars">
          {valid.length > recent.length && <p>Latest {recent.length} of {valid.length} approved tests</p>}
          <ul>
            {recent.map(score => {
              const result = gradeResult(score.marks, score.maximum)
              return (
                <li key={score.id}>
                  <a href={score.href} className="record-bar">
                    <span><strong>{score.title}</strong><small><SubjectLabel subject={score.subject} /> Ã‚· {dateText(score.date)}</small></span>
                    <span className="record-track" aria-hidden="true"><i style={{ width: result.percentage + '%' }} /></span>
                    <b>{result.percentage}%<small>{score.marks} / {score.maximum} marks</small></b>
                    <CaretRightIcon aria-hidden />
                  </a>
                </li>
              )
            })}
          </ul>
        </div>
      ) : (
        <div className="record-bars">
          <p>Approved marks by subject</p>
          <SubjectBars scores={valid} />
        </div>
      )}
    </Card>
  )
}

export function SubjectBars({ scores }: { scores: Score[] }) {
  return (
    <ul>
      {scoresBySubject(scores).map(([subject, rows]) => {
        const { earned, possible, overall } = aggregateGrades(rows)
        if (!overall) return null
        return (
          <li key={subject} className="record-bar">
            <span><strong><SubjectLabel subject={subject} /></strong><small>{earned} / {possible} marks Ã‚· {rows.length} {rows.length === 1 ? 'test' : 'tests'}</small></span>
            <span className="record-track" aria-hidden="true"><i style={{ width: overall.percentage + '%' }} /></span>
            <b>{overall.percentage}%</b>
            <GradeChip grade={overall.grade} className="record-letter" />
          </li>
        )
      })}
    </ul>
  )
}
