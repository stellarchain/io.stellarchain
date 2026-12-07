"use client"

import * as React from "react"
import { type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"
import { ToggleGroup as ToggleGroupPrimitive } from "radix-ui"

import { tabsTriggerClassName } from "@/components/ui/tabs"
import { toggleVariants } from "@/components/ui/toggle"

// Explorer deviation: a horizontal single-choice group is the kit's segmented
// control, drawn exactly as the tab row draws it: a track, and the chosen
// segment raised inside it. Multiple-choice groups keep the pill toggles. The
// track scrolls sideways rather than wrapping onto a second line, except when a
// caller lays it out as a grid: then it grows to show every row, because a
// 32px track would hide the rows below the first with nothing to say they exist.
const SEGMENT_TRACK =
  "group/toggle-group inline-flex h-8 w-fit max-w-full shrink-0 items-center gap-px overflow-x-auto rounded-[10px] bg-fill-tertiary p-[3px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden data-more:[mask-image:linear-gradient(to_right,#000_calc(100%-2rem),transparent)] [&.grid]:h-auto [&.grid]:gap-y-0.5 [&.grid]:overflow-visible"
const SEGMENT_ON =
  "data-[state=on]:bg-widget-surface data-[state=on]:font-semibold data-[state=on]:text-heading data-[state=on]:shadow-[0_1px_3px_0_rgb(0_0_0/0.12),0_0_0_0.5px_rgb(0_0_0/0.04)] dark:data-[state=on]:bg-fill dark:data-[state=on]:shadow-none"

const ToggleGroupContext = React.createContext<
  VariantProps<typeof toggleVariants> & {
    spacing?: number
    orientation?: "horizontal" | "vertical"
    segmented?: boolean
  }
>({
  size: "default",
  variant: "default",
  spacing: 2,
  orientation: "horizontal",
  segmented: false,
})

function ToggleGroup({
  className,
  variant,
  size,
  spacing = 2,
  orientation = "horizontal",
  children,
  ...props
}: React.ComponentProps<typeof ToggleGroupPrimitive.Root> &
  VariantProps<typeof toggleVariants> & {
    spacing?: number
    orientation?: "horizontal" | "vertical"
  }) {
  const segmented = props.type === "single" && orientation === "horizontal"
  // A track too long for its row fades at the right edge until it is scrolled to the end.
  const track = React.useRef<HTMLDivElement>(null)
  const [more, setMore] = React.useState(false)
  React.useEffect(() => {
    const element = track.current
    if (!segmented || !element) return
    const check = () => setMore(element.scrollLeft + element.clientWidth < element.scrollWidth - 1)
    check()
    const observer = new ResizeObserver(check)
    observer.observe(element)
    for (const child of element.children) observer.observe(child)
    element.addEventListener("scroll", check, { passive: true })
    return () => {
      observer.disconnect()
      element.removeEventListener("scroll", check)
    }
  }, [segmented, children])
  return (
    <ToggleGroupPrimitive.Root
      ref={track}
      data-more={segmented && more ? "" : undefined}
      data-slot="toggle-group"
      data-variant={segmented ? "segmented" : variant}
      data-size={size}
      data-spacing={spacing}
      data-orientation={orientation}
      style={{ "--gap": spacing } as React.CSSProperties}
      className={cn(
        segmented
          ? SEGMENT_TRACK
          : "group/toggle-group flex w-fit flex-row items-center gap-[--spacing(var(--gap))] rounded-full data-vertical:flex-col data-vertical:rounded-2xl data-vertical:items-stretch",
        className
      )}
      {...props}
    >
      <ToggleGroupContext.Provider
        value={{ variant, size, spacing, orientation, segmented }}
      >
        {children}
      </ToggleGroupContext.Provider>
    </ToggleGroupPrimitive.Root>
  )
}

function ToggleGroupItem({
  className,
  children,
  variant = "default",
  size = "default",
  ...props
}: React.ComponentProps<typeof ToggleGroupPrimitive.Item> &
  VariantProps<typeof toggleVariants>) {
  const context = React.useContext(ToggleGroupContext)

  if (context.segmented)
    return (
      <ToggleGroupPrimitive.Item
        data-slot="toggle-group-item"
        data-variant="segmented"
        className={cn(tabsTriggerClassName, SEGMENT_ON, className)}
        {...props}
      >
        {children}
      </ToggleGroupPrimitive.Item>
    )

  return (
    <ToggleGroupPrimitive.Item
      data-slot="toggle-group-item"
      data-variant={context.variant || variant}
      data-size={context.size || size}
      data-spacing={context.spacing}
      className={cn(
        "shrink-0 group-data-[spacing=0]/toggle-group:rounded-none group-data-[spacing=0]/toggle-group:px-2 focus:z-10 focus-visible:z-10 group-data-[spacing=0]/toggle-group:has-data-[icon=inline-end]:pr-1.5 group-data-[spacing=0]/toggle-group:has-data-[icon=inline-start]:pl-1.5 group-data-horizontal/toggle-group:data-[spacing=0]:first:rounded-l-full group-data-vertical/toggle-group:data-[spacing=0]:first:rounded-t-lg group-data-horizontal/toggle-group:data-[spacing=0]:last:rounded-r-full group-data-vertical/toggle-group:data-[spacing=0]:last:rounded-b-lg group-data-horizontal/toggle-group:data-[spacing=0]:data-[variant=outline]:border-l-0 group-data-vertical/toggle-group:data-[spacing=0]:data-[variant=outline]:border-t-0 group-data-horizontal/toggle-group:data-[spacing=0]:data-[variant=outline]:first:border-l group-data-vertical/toggle-group:data-[spacing=0]:data-[variant=outline]:first:border-t",
        toggleVariants({
          variant: context.variant || variant,
          size: context.size || size,
        }),
        className
      )}
      {...props}
    >
      {children}
    </ToggleGroupPrimitive.Item>
  )
}

export { ToggleGroup, ToggleGroupItem }
