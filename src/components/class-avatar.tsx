export function ClassAvatar({ name }: { name: string }) {
  const label = name.trim().replace(/^class\s+/i, '').normalize().toUpperCase()
  const words = label.match(/[\p{L}\p{N}\p{M}]+/gu) ?? []
  const first = words[0] ?? ''
  const last = words.length > 1 ? words[words.length - 1] : ''
  const initials = /^\d/.test(first)
    ? first.slice(0, last ? 2 : 3) + (Array.from(last)[0] ?? '')
    : [first, last].map(word => Array.from(word)[0]).join('')

  let hue = 0
  for (const char of label) hue = (hue * 31 + char.charCodeAt(0) * 137) % 360

  return (
    <span
      aria-hidden="true"
      className="roster-avatar grid shrink-0 place-items-center rounded-full leading-none font-semibold"
      style={{ backgroundColor: `oklch(92% 0.045 ${hue})`, color: `oklch(34% 0.09 ${hue})` }}
    >
      {initials || '#'}
    </span>
  )
}
