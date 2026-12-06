import gemini from '../../assets/providers/gemini-color.svg'
import groq from '../../assets/providers/groq.svg'
import grok from '../../assets/providers/grok.svg'
import openai from '../../assets/providers/openai.svg'
import type { Provider } from './api'

// Brand artwork from @lobehub/icons-static-svg 1.107.0. License is beside the assets.
const logos = { gemini, groq, grok, openai }

export function ProviderLogo({ id, size = 22 }: { id: Provider; size?: number }) {
  return (
    <img
      src={logos[id]}
      alt=""
      width={size}
      height={size}
      className={id === 'gemini' ? 'shrink-0' : 'shrink-0 dark:invert'}
    />
  )
}
