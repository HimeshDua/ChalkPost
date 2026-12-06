import { useId, useState } from 'react'
import { hapticsEnabled, outcomeFeedback, setHapticsEnabled } from '../lib/haptics'
import { Button } from './ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card'
import { Switch } from './ui/switch'

const messages = {
  requested: 'Test pulse requested.',
  unavailable: 'This browser does not support vibration.',
  disabled: 'Turn vibration on to try it.',
  'reduced-motion': 'Vibration is paused while Reduce motion is on.',
  blocked: 'Pulse blocked. Check device vibration settings.',
  hidden: 'Return to this screen to try vibration.',
}

export function HapticSettings() {
  const title = useId()
  const [enabled, setEnabled] = useState(hapticsEnabled)
  const [message, setMessage] = useState('')
  return <Card role="region" aria-labelledby={title} size="sm">
    <CardHeader className="items-center">
      <CardTitle><h2 id={title}><label htmlFor={title + '-switch'}>Device vibration</label></h2></CardTitle>
      <CardDescription id={title + '-hint'}>One pulse for success, two when an action needs attention.</CardDescription>
      <CardAction className="row-span-2 self-center">
        <Switch id={title + '-switch'} aria-labelledby={title} aria-describedby={title + '-hint'}
          checked={enabled} onCheckedChange={next => {
            const persisted = setHapticsEnabled(next)
            setEnabled(next)
            setMessage(persisted ? '' : 'Saved for this session only.')
          }}
        />
      </CardAction>
    </CardHeader>
    <CardContent className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <Button type="button" variant="outline" size="sm" disabled={!enabled}
        onClick={() => setMessage(messages[outcomeFeedback('success')])}>Test vibration</Button>
      <span role="status" className="min-w-0 text-xs leading-relaxed text-muted-foreground">{message}</span>
    </CardContent>
  </Card>
}
