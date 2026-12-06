import type { ReactNode } from 'react'
import { matchingSubject } from '../domain/subjects'
import './subject-icon.css'

// Filled silhouettes keep the small metadata version legible without a surrounding tile.
const artwork: Record<string, ReactNode> = {
  Math: <>
    <path fill="#8AB4F8" stroke="#395E96" d="M3 25.5V7.2c0-2.3 2.3-3.2 4-1.5l19.6 19.6c1.5 1.5.5 3.7-1.7 3.7H6.5A3.5 3.5 0 0 1 3 25.5Z M8.5 22.4q0 .9.9.9h6.1q1 0 .3-.8l-6.5-6.6q-.8-.8-.8.4Z" fillRule="evenodd" />
    <path stroke="#395E96" d="M7 26v2m4-2v2m4-2v2" />
    <g transform="rotate(42 22 10)"><path fill="#FDD663" stroke="#825522" d="M19.6 4.4a2.4 2.4 0 0 1 4.8 0v11.1q0 .6-.3 1.2l-1.6 2.9q-.5.9-1 0l-1.6-2.9q-.3-.6-.3-1.2Z" /><path fill="#F28B82" d="M20.2 4.5a1.8 1.8 0 0 1 3.6 0v2h-3.6Z" /><path fill="#67482A" d="m21 17 1 2 1-2Z" /></g>
  </>,
  Physics: <>
    <g transform="rotate(-26 16 16)">
      <ellipse cx="16" cy="16" rx="15" ry="4.6" fill="none" stroke="#A2793C" strokeWidth="2.1" />
      <circle cx="16" cy="15.5" r="10" fill="#AECBFA" stroke="#405D91" />
      <path d="M8.4 11.4c3.3 2.4 8.9 3.6 14.9 2.2" stroke="#6F98D7" fill="none" />
      <path d="M1 16c0 6.1 30 6.1 30 0" stroke="#946A32" strokeWidth="3.4" fill="none" />
      <path d="M1 16c0 6.1 30 6.1 30 0" stroke="#FDDC86" strokeWidth="1.9" fill="none" />
    </g>
    <path d="M10.8 10.4q1.5-2 4.2-2.4" stroke="#F0F6FF" strokeWidth="2.2" />
  </>,
  Chemistry: <g transform="rotate(8 16 18)">
    <path d="M12.5 7h7v6c0 1.1.7 1.7 1.6 2.2a8.2 8.2 0 1 1-10.2 0c.9-.5 1.6-1.1 1.6-2.2Z" fill="#D5F0EB" stroke="#38776B" />
    <rect x="11.3" y="5.8" width="9.4" height="3" rx="1.5" fill="#B8DFD6" stroke="#38776B" />
    <path d="M8.8 21c2.7-3 5.5-2.6 8.7-1.2 2 .9 3.8.6 5.5-.4 1.8 5.4-2.2 9-7 9-4.3 0-7.4-3.2-7.2-7.4Z" fill="#81C995" />
    <circle cx="13" cy="24" r="1.35" fill="#38866D" /><circle cx="17.5" cy="3" r="1.4" fill="#74BAA4" />
  </g>,
  'ISL/Ethic': <>
    <path d="M2 10q0-2.3 2-2.6 6.5-.9 12 2.7 5.5-3.6 12-2.7 2 .3 2 2.6v13.2q0 2.6-2.5 2.3-5.6-.5-10 2.1-1.5.9-3 0-4.4-2.6-10-2.1Q2 25.8 2 23.2Z" fill="#F6AEA7" stroke="#935B59" />
    <path d="M4.5 7.8q0-2.1 2.2-2.1 4.7 0 9.3 3.3 4.6-3.3 9.3-3.3 2.2 0 2.2 2.1v12.5q0 2.1-2 2.1-5 .1-9.5 3.2-4.5-3.1-9.5-3.2-2 0-2-2.1Z" fill="#FCE5DE" stroke="#935B59" />
    <path d="M16 10v15" stroke="#935B59" /><path d="m20 7.6 4-1.1v10l-2-1.2-2 2.4Z" fill="#C36A50" />
  </>,
  PST: <>
    <path d="M2 12q0-1.8 1.7-2.4l5.6-2q1.6-.6 3.3 0l7 2.2q1.4.4 2.8-.1l5-1.8Q30 7 30 9.8v13q0 1.8-1.7 2.4l-5.8 2.1q-1.5.5-3 .1l-7-2.3q-1.5-.4-2.8.1l-5 1.8Q2 28 2 25.3Z" fill="#CEEAD6" stroke="#457868" />
    <path d="m11 8 10 3v16l-10-3Z" fill="#8DCBB5" /><path d="m11 9 0 15m10-12v14" stroke="#619C87" />
    <path d="M24.5 8c0 4-5.5 9.6-5.5 9.6S13.5 12 13.5 8a5.5 5.5 0 1 1 11 0Z" fill="#F6AEA7" stroke="#914E48" /><circle cx="19" cy="8" r="1.9" fill="#FFF0EC" />
  </>,
}
const fallback = <path d="M6 4h17a2 2 0 0 1 2 2v21H8a3 3 0 0 1-3-3V6a2 2 0 0 1 1-2Zm2 19h16" fill="#DBE2EA" stroke="#596779" />

export function SubjectIcon({ subject, size = 20, className = '' }: { subject: string; size?: number; className?: string }) {
  const name = matchingSubject(subject)
  return (
    <svg className={'subject-icon ' + className} width={size} height={size} viewBox="-1 -1 34 34" fill="none" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {name ? artwork[name] ?? fallback : fallback}
    </svg>
  )
}

export function SubjectLabel({ subject }: { subject: string }) {
  return <span className="subject-label"><SubjectIcon subject={subject} size={16} /><span>{subject}</span></span>
}
