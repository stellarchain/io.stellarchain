import { cn } from "@/lib/utils"

/**
 * A still block that stands in for content while it loads. A span, so it is
 * valid inside text; hidden from assistive technology unless it is given a
 * role, such as a labelled loading status.
 */
function Skeleton({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="skeleton"
      aria-hidden={props.role ? undefined : true}
      className={cn("skeleton block rounded-md", className)}
      {...props}
    />
  )
}

export { Skeleton }
