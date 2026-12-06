import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-md border text-sm font-medium whitespace-nowrap transition-[background-color,border-color,color,box-shadow] outline-none select-none focus-visible:border-foreground/60 focus-visible:ring-2 focus-visible:ring-foreground/15 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          "cp-action bg-primary text-primary-foreground shadow-action " +
          "hover:bg-[color-mix(in_srgb,var(--primary),black_8%)] hover:shadow-action-hover " +
          "active:bg-[color-mix(in_srgb,var(--primary),black_16%)]",
        outline:
          "cp-control bg-card text-card-foreground hover:bg-muted aria-expanded:bg-muted active:bg-foreground/10",
        secondary:
          "cp-control bg-secondary text-secondary-foreground " +
          "hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)] " +
          "aria-expanded:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_8%)] " +
          "active:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_10%)]",
        ghost:
          "hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50",
        destructive:
          "bg-destructive/10 text-destructive hover:bg-destructive/20 focus-visible:border-destructive/40 focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:hover:bg-destructive/30 dark:focus-visible:ring-destructive/40",
        link: "text-link underline-offset-4 hover:underline",
      },
      size: {
        default:
          "h-9 gap-1.5 px-3.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        xs: "h-6 gap-1 rounded-sm px-2 text-xs in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-8 gap-1 rounded-sm px-2.5 text-[0.8rem] in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-10 gap-1.5 px-4 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        icon: "size-9",
        "icon-xs":
          "size-6 rounded-sm in-data-[slot=button-group]:rounded-lg [&_svg:not([class*='size-'])]:size-3",
        "icon-sm":
          "size-7 rounded-sm in-data-[slot=button-group]:rounded-lg",
        "icon-lg": "size-9",
      },
    },
    compoundVariants: [
      { variant: ["ghost", "destructive", "link"], className: "border-transparent bg-clip-padding" },
      {
        variant: ["default", "secondary", "outline"],
        className:
          "active:shadow-action-pressed disabled:shadow-none aria-disabled:shadow-none focus-visible:ring-link " +
          "focus-visible:ring-offset-2 focus-visible:ring-offset-background",
      },
      {
        variant: ["secondary", "outline"],
        className: "shadow-control hover:border-foreground/30 hover:shadow-control-hover aria-expanded:border-foreground/30 aria-expanded:shadow-action-pressed",
      },
      {
        variant: ["default", "secondary", "outline"],
        size: "default",
        className: "h-8 rounded-[0.625rem] px-3 text-[0.8125rem] font-[550] [@media(any-pointer:coarse)]:min-h-11",
      },
    ],
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
