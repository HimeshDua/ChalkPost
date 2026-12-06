import { Switch as BaseSwitch } from '@base-ui/react/switch'

export function Switch(props: Omit<BaseSwitch.Root.Props, 'className' | 'children' | 'render' | 'nativeButton'>) {
  return (
    <BaseSwitch.Root {...props} nativeButton render={<button type="button" />}
      className="group grid size-11 shrink-0 place-items-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50">
      <span aria-hidden="true" className="flex h-5 w-9 items-center rounded-full bg-muted-foreground p-0.5 group-data-checked:bg-primary">
        <BaseSwitch.Thumb className="size-4 rounded-full bg-white shadow-sm motion-safe:transition-transform group-data-checked:translate-x-4" />
      </span>
    </BaseSwitch.Root>
  )
}
