import { useId, useState } from 'react'
import { hapticsEnabled, outcomeFeedback, setHapticsEnabled } from '../lib/haptics'
import { Button } from './ui/button'
import { Card, CardContent, CardHeader, CardTitle } from './ui/card'
import { Checkbox } from './ui/checkbox'

const messages = {
  requested: 'Pulse requested. If you felt nothing, check vibration in your phone settings.',
  unavailable: 'This browser does not support vibration.',
  disabled: 'Turn vibration on to try it.',
  'reduced-motion': 'Vibration is paused while Reduce motion is on.',
  blocked: 'Your device or browser blocked the pulse. Check your vibration settings.',
  hidden: 'Return to this screen to try vibration.',
}

export function HapticSettings() {
  const title = useId()
  const [enabled, setEnabled] = useState(hapticsEnabled)
  const [message, setMessage] = useState('')
  return <Card role="region" aria-labelledby={title} size="sm">
    <CardHeader><CardTitle><h2 id={title}>Vibration</h2></CardTitle></CardHeader>
    <CardContent className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium">
          <Checkbox checked={enabled} onCheckedChange={next => {
            const persisted = setHapticsEnabled(next)
            setEnabled(next)
            setMessage(persisted ? '' : 'This preference applies until you close or reload ChalkPost.')
          }} /> Vibrate on this device
        </label>
        <Button type="button" variant="outline" size="sm" disabled={!enabled}
          onClick={() => setMessage(messages[outcomeFeedback('success')])}>Test vibration</Button>
      </div>
      <p className="text-sm text-muted-foreground">One pulse confirms an action. Two pulses mean it needs attention.</p>
      <p role="status" className="text-sm text-muted-foreground empty:hidden">{message}</p>
    </CardContent>
  </Card>
}
