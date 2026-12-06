import './dot.css'

export type DotPose = 'peek' | 'sleep' | 'search' | 'wait' | 'think' | 'cheer'

export function Dot({ pose, compact = false }: { pose: DotPose; compact?: boolean }) {
  return (
    <img
      key={pose}
      data-pose={pose}
      className={compact ? 'dot-mascot dot-compact' : 'dot-mascot'}
      src={'/dot/' + pose + '.png'}
      alt=""
      aria-hidden="true"
      decoding="async"
      draggable={false}
      width={96}
      height={80}
    />
  )
}
