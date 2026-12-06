import { useId, useState } from 'react'
import { CaretLeftIcon, CaretRightIcon, ChartLineUpIcon } from '@phosphor-icons/react'
import { Button } from '../../components/ui/button'
import { Card } from '../../components/ui/card'
import { dateLabel, gradeResult } from '../../domain/classroom'
import { aggregateGrades } from './student-record'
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
            <small>{start + 1}–{start + rows.length} of {scores.length}</small>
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
                title={p.title + ' · ' + p.percentage + '%'}>
                <span />
              </button>
              <small>{repeatedDates ? p.title : dates[index]}</small>
            </div>
          ))}
        </div>
      )}
      <div aria-live="polite" aria-atomic="true" className="record-selected">
        <a href={current.href}>
          <div><strong>{current.title}</strong><small>{dateText(current.date)} · {current.marks} / {current.maximum} marks</small></div>
          <b>{current.percentage}%</b><CaretRightIcon aria-hidden />
        </a>
      </div>
    </div>
  )
}

export function StudentCharts({ scores }: { scores: Score[] }) {
  const id = useId()
  const [view, setView] = useState('Tests')
  const subjects = new Map<string, Score[]>()
  const valid = scores.filter(s => Number.isFinite(s.maximum) && s.maximum > 0 && Number.isFinite(s.marks) && s.marks >= 0)
  for (const score of valid) {
    const subject = score.subject.trim() || 'Other'
    const rows = subjects.get(subject) ?? []
    rows.push(score)
    subjects.set(subject, rows)
  }
  if (!valid.length) return null
  const mode = view === 'Trend' && valid.length < 2 ? 'Tests' : view
  const recent = valid.slice(-4).reverse()
  return (
    <Card className="record-chart" role="region" aria-labelledby={id}>
      <header>
        <h2 id={id}><ChartLineUpIcon aria-hidden />Performance</h2>
        <div className="record-switch" role="group" aria-label="Performance view">
          {(valid.length > 1 ? ['Tests', 'Subjects', 'Trend'] : ['Tests', 'Subjects']).map(label => (
            <button key={label} type="button" aria-pressed={mode === label} onClick={() => setView(label)}>
              {label}
            </button>
          ))}
        </div>
      </header>
      {mode === 'Trend' ? <Trend scores={valid} /> : mode === 'Tests' ? (
        <div className="record-bars">
          <p>Latest approved tests</p>
          <ul>
            {recent.map(score => {
              const result = gradeResult(score.marks, score.maximum)
              return (
                <li key={score.id}>
                  <a href={score.href} className="record-bar">
                    <span><strong>{score.title}</strong><small>{score.subject} · {dateText(score.date)}</small></span>
                    <span className="record-track" aria-hidden="true"><i style={{ width: result.percentage + '%' }} /></span>
                    <b>{result.percentage}%</b>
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
          <ul>
            {Array.from(subjects).sort(([a], [b]) => a.localeCompare(b)).map(([subject, rows]) => {
              const { earned, possible, overall } = aggregateGrades(rows)
              if (!overall) return null
              return (
                <li key={subject} className="record-bar">
                  <span><strong>{subject}</strong><small>{earned} / {possible} marks · {rows.length} {rows.length === 1 ? 'test' : 'tests'}</small></span>
                  <span className="record-track" aria-hidden="true"><i style={{ width: overall.percentage + '%' }} /></span>
                  <b>{overall.percentage}%</b>
                  <span className="record-letter cp-label cp-label-blue">{overall.grade}</span>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </Card>
  )
}
