const tones = {
  neutral: 'cp-label-muted',
  success: 'cp-label-blue',
  attention: 'cp-label-outline',
}

export function Chip({ label, tone = 'neutral' }: { label: string; tone?: keyof typeof tones }) {
  return <span data-slot="chip" className={`cp-label ${tones[tone]}`}>{label}</span>
}
