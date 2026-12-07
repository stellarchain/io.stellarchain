import { cn } from "@/lib/utils"

// Drawn here rather than taken from Fluent: a Fluent icon that is given a label takes the role "img", and this is a status.
function Spinner({ className, ...props }: React.ComponentProps<"svg">) {
  return (
    <svg data-slot="spinner" role="status" aria-label="Loading" viewBox="0 0 16 16" fill="none" className={cn("size-4 animate-spin motion-reduce:animate-none", className)} {...props}>
      <path d="M8 2a6 6 0 1 0 6 6" stroke="currentColor" strokeLinecap="round" />
    </svg>
  )
}

export { Spinner }
