import type { ReactNode } from 'react'
import { avatarKeys, type AvatarKey } from '../domain/avatar'

const ink = '#242239'
const cream = '#fff6e6'

function Eyes({ y = 33, gap = 10, wink = false }: { y?: number; gap?: number; wink?: boolean }) {
  return <g fill={ink} transform={'translate(32 ' + y + ')'}>
    {[-gap, gap].map(x => wink && x > 0
      ? <path key={x} d={'M' + (x - 3) + ' 1q3-4 6 0'} fill="none" stroke={ink} strokeWidth="2.3" strokeLinecap="round" />
      : <g key={x}><ellipse cx={x} rx="2.6" ry="3.4" /><circle cx={x - .7} cy="-1.2" r=".85" fill="white" /></g>)}
  </g>
}

const blush = <g fill="#f58688" opacity=".75"><ellipse cx="17" cy="39" rx="3.6" ry="2" /><ellipse cx="47" cy="39" rx="3.6" ry="2" /></g>
const smile = <path d="M28 40q4 5 8 0" fill="none" stroke={ink} strokeWidth="2" strokeLinecap="round" />
const muzzle = <g>
  <ellipse cx="32" cy="41" rx="10" ry="7.5" fill={cream} />
  <path d="M28 37q4-2 8 0l-4 4z" fill={ink} />
  <path d="M32 40v2m-5 0q2 4 5 0 3 4 5 0" fill="none" stroke={ink} strokeWidth="1.6" strokeLinecap="round" />
</g>
function Ears({ fur, inside }: { fur: string; inside: string }) {
  return <>{[15,49].map(x => <g key={x}><circle cx={x} cy="19" r="10" fill={fur} /><circle cx={x} cy="19" r="5.5" fill={inside} /></g>)}</>
}
function Scarf({ color }: { color: string }) {
  return <g fill={color}>
    <path d="M12 67q1-21 20-21t20 21" />
    <rect x="14" y="48" width="36" height="9" rx="4.5" />
    <path d="M19 56h26" stroke={ink} strokeOpacity=".16" strokeWidth="2" />
    <path d="M38 54l5 11" stroke={cream} strokeWidth="4" />
  </g>
}
const pointed = <path d="M10 28 9 9q0-3 3-1l13 9q7-2 14 0l13-9q3-2 3 1l-1 19q4 23-22 25Q6 51 10 28Z" />
const inner = <path d="m14 15 7 6-7 4zm36 0-7 6 7 4z" fill="#ffadac" />

const mascots = {
  owl: { label: 'Owl', background: '#e6deff', face: <>
    <Scarf color="#7661bf" />
    <path fill="#7053b7" d="M9 10l13 7q10-4 20 0l13-7-1 23q0 21-22 21T10 33Z" />
    <path fill="#af96f0" d="m24 18 8 9 8-9-8-2z" />
    {[22,42].map(x => <circle key={x} cx={x} cy="32" r="10.5" fill={cream} stroke={ink} strokeWidth="2" />)}
    <Eyes y={32} /><path d="m28 39 4-3 4 3-4 6z" fill="#ffa631" />
  </> },
  fox: { label: 'Fox', background: '#ffe6bd', face: <>
    <Scarf color="#158b88" /><g fill="#ef7334">{pointed}</g>{inner}
    <path fill={cream} d="M9 32q14 0 23 10 9-10 23-10-1 14-23 22Q10 46 9 32" />
    <Eyes y={31} /><path d="M27 39q5-2 10 0-5 10-10 0" fill={ink} />
  </> },
  cat: { label: 'Cat', background: '#ffdce8', face: <>
    <Scarf color="#cf507c" /><g fill="#51445e">{pointed}</g>{inner}
    <path fill={cream} d="M32 21q2 13 10 16 8 13-10 16-18-3-10-16 8-3 10-16" />
    <g fill="#f6d96f"><circle cx="22" cy="32" r="5" /><circle cx="42" cy="32" r="5" /></g>
    <Eyes y={32} />{muzzle}<path d="m17 40-11-2m11 5L7 46m40-6 11-2m-11 5 10 3" stroke={ink} strokeWidth="1.5" />
  </> },
  frog: { label: 'Frog', background: '#d8f3b5', face: <>
    <Scarf color="#328b68" /><ellipse cx="32" cy="37" rx="24" ry="16" fill="#62bf79" />
    {[20,44].map(x => <circle key={x} cx={x} cy="25" r="8" fill="white" stroke="#62bf79" strokeWidth="5" />)}
    <Eyes y={25} gap={12} />{blush}<path d="M23 37q9 13 18 0Z" fill={ink} /><path d="M28 42q4-4 8 0-4 3-8 0" fill="#ff9496" />
    <path fill="#258253" d="M32 17Q20 16 23 7q9 0 9 10Q33 5 43 6q0 10-11 11" />
  </> },
  panda: { label: 'Panda', background: '#cde9ff', face: <>
    <Scarf color="#477bcc" /><Ears fur={ink} inside="#454056" />
    <ellipse cx="32" cy="33" rx="23" ry="20" fill="#fffefa" />
    {[22,42].map(x => <ellipse key={x} cx={x} cy="33" rx="6.6" ry="8" fill="#383447" transform={'rotate(' + (x < 32 ? 30 : -30) + ' ' + x + ' 33)'} />)}
    <Eyes />{muzzle}<path d="M23 14q3-11 17-6l4 8" fill="#f8b535" /><path d="M28 15h20" stroke="#db7027" strokeWidth="3" strokeLinecap="round" />
  </> },
  axolotl: { label: 'Axolotl', background: '#e4ddff', face: <>
    <Scarf color="#9763cc" />
    <path d="M16 32 5 21m11 13L3 33m14 4L7 45m41-13 11-11M48 34l13-1m-14 4 10 8" stroke="#dc5290" strokeWidth="6" strokeLinecap="round" />
    <ellipse cx="32" cy="34" rx="21" ry="18" fill="#ffafd0" />
    <path d="M25 21q5-3 10-2" stroke="#ffe4ed" strokeWidth="3" strokeLinecap="round" fill="none" />
    <Eyes />{blush}{smile}
  </> },
  bunny: { label: 'Bunny', background: '#f9dfef', face: <>
    <Scarf color="#9671d3" />
    {[22,42].map(x => <g key={x} transform={'rotate(' + (x < 32 ? -12 : 12) + ' ' + x + ' 24)'}>
      <ellipse cx={x} cy="18" rx="7" ry="16" fill="#fffaf2" /><ellipse cx={x} cy="18" rx="3" ry="11" fill="#f6a3ad" />
    </g>)}
    <ellipse cx="32" cy="37" rx="21" ry="17" fill="#fffaf2" /><Eyes y={35} />{blush}{muzzle}
  </> },
  tiger: { label: 'Tiger', background: '#ffedaf', face: <>
    <Scarf color="#c74931" /><Ears fur="#e68722" inside="#603934" />
    <ellipse cx="32" cy="33" rx="23" ry="20" fill="#ffad36" />
    <path fill="#543237" d="m28 13 4 12 4-12m-16 3 5 8-1-10m20 2-5 8 1-10M9 31l8 4-8 1m46-5-8 4 8 1M11 40l8 1-6 3m40-4-8 1 6 3" />
    <Eyes wink />{muzzle}
  </> },
  bear: { label: 'Bear', background: '#ffdcc3', face: <>
    <Scarf color="#468678" /><Ears fur="#ab643e" inside="#f4b886" />
    <ellipse cx="32" cy="33" rx="22" ry="20" fill="#b8754a" /><Eyes />{muzzle}
    <path d="M14 24Q17 7 32 7t18 17" fill="#427db4" /><rect x="12" y="20" width="40" height="7" rx="3.5" fill="#76b7df" /><circle cx="32" cy="7" r="4.5" fill="#fff4cf" />
  </> },
  penguin: { label: 'Penguin', background: '#c7ecf6', face: <>
    <ellipse cx="32" cy="36" rx="22" ry="27" fill="#25314e" />
    <path d="M32 27q-13-17-17 8-3 17 17 20 20-3 17-20-4-25-17-8" fill="#fffaf1" />
    <Eyes y={34} gap={9} />{blush}<path d="m25 40 7-5 7 5-7 5z" fill="#ffac24" /><Scarf color="#e55247" />
  </> },
  koala: { label: 'Koala', background: '#d6efe5', face: <>
    <Scarf color="#e39a32" /><Ears fur="#77899b" inside="#ffbfbc" />
    <ellipse cx="32" cy="34" rx="21" ry="19" fill="#a2b3bf" />
    <path d="m26 18 1-8 5 5 5-6 1 10" fill="#a2b3bf" />
    <Eyes />{blush}<ellipse cx="32" cy="36" rx="5" ry="7" fill={ink} /><path d="M29 46q3 2 6 0" stroke={ink} strokeWidth="1.6" fill="none" />
  </> },
  dot: { label: 'Dot', background: '#ded2ff', face: <image href="/dot/icon-192.png" width="64" height="64" /> },
} satisfies Record<AvatarKey, { label: string; background: string; face: ReactNode }>

export type MascotKey = AvatarKey

export function mascotKey(value?: string): MascotKey {
  return avatarKeys.find(key => key === value) ?? 'owl'
}

export const mascotOptions = avatarKeys.map(key => ({ key, label: mascots[key].label }))

export function Mascot({ variant, size = 48 }: { variant?: string; size?: number }) {
  const mascot = mascots[mascotKey(variant)]
  return (
    <svg aria-hidden="true" focusable="false" width={size} height={size} viewBox="0 0 64 64"
      style={{ borderRadius: '50%', flexShrink: 0, overflow: 'hidden' }}>
      <rect width="64" height="64" fill={mascot.background} />
      {mascot.face}
    </svg>
  )
}
