import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"
import { Slot } from "radix-ui"

const badgeVariants = cva(
  "group/badge inline-flex w-fit shrink-0 items-center justify-center overflow-hidden border border-transparent font-medium whitespace-nowrap transition-all focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&>svg]:pointer-events-none",
  {
    variants: {
      variant: {
        default: "bg-(--chip-bg) text-(--chip-fg) [a]:hover:opacity-85",
        brand: "bg-ios-yellow/20 text-ios-yellow",
        secondary: "bg-fill-tertiary text-secondary [a]:hover:bg-fill-secondary",
        success: "bg-ios-green/15 text-ios-green [a]:hover:bg-ios-green/25",
        contract: "bg-ios-purple/15 text-ios-purple [a]:hover:bg-ios-purple/25",
        destructive: "bg-ios-red/15 text-ios-red [a]:hover:bg-ios-red/25",
        outline: "border-border text-secondary [a]:hover:bg-fill-tertiary [a]:hover:text-heading",
        ghost: "text-secondary hover:bg-fill-tertiary hover:text-heading",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "h-5 gap-1 rounded-full px-2 py-0.5 text-[0.6875rem] font-semibold [&>svg]:size-3!",
        context: "h-8 gap-1.5 rounded-full px-3 py-0 text-xs has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 [&>svg]:size-3.5!",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Badge({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "span"

  return (
    <Comp
      data-slot="badge"
      data-variant={variant}
      data-size={size}
      className={cn(badgeVariants({ variant, size }), className)}
      {...props}
    />
  )
}

export { Badge, badgeVariants }
