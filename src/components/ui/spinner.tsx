import { cn } from "cn"
import { Loading } from "../icons"

function Spinner({ className, ...props }: React.ComponentProps<typeof Loading>) {
  return (
    <Loading data-slot="spinner" role="status" aria-label="Loading" className={cn("size-4 animate-spin", className)} {...props} />
  )
}

export { Spinner }
