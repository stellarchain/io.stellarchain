"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import { Tooltip as TooltipPrimitive } from "radix-ui"

function TooltipProvider({
  delayDuration = 0,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Provider>) {
  return (
    <TooltipPrimitive.Provider
      data-slot="tooltip-provider"
      delayDuration={delayDuration}
      {...props}
    />
  )
}

// Touch has no hover, and Radix opens a tapped trigger on focus only to close it
// on the click. Here a tap toggles from the state the finger found: closed opens,
// open closes. An outside tap still closes, and the trigger's own action runs.
const TapContext = React.createContext<{ down: () => void; tap: () => void; focus: () => void; blur: () => void } | null>(null)

function Tooltip({
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Root>) {
  const [own, setOwn] = React.useState(defaultOpen)
  const open = openProp ?? own
  const current = React.useRef(open), atDown = React.useRef(open), skipClose = React.useRef(false)
  // Focusing a trigger below the fold makes the browser scroll it into view, and
  // Radix closes a tooltip when its trigger's page scrolls. That close would hide
  // the tip from the keyboard user who just asked for it, so it is ignored for a
  // moment after focus. Blur clears the mark first, so leaving still closes.
  const focusedAt = React.useRef(0)
  React.useEffect(() => { current.current = open }, [open])
  const set = React.useCallback(
    (next: boolean) => {
      current.current = next
      if (openProp === undefined) setOwn(next)
      onOpenChange?.(next)
    },
    [openProp, onOpenChange],
  )
  // Radix closes on the tapped trigger's click, in the same dispatch as the
  // tap: skip that one close only, so any later outside tap still closes.
  const change = React.useCallback(
    (next: boolean) => {
      if (!next && skipClose.current) return
      if (!next && focusedAt.current && performance.now() - focusedAt.current < 400) return
      set(next)
    },
    [set],
  )
  const touch = React.useMemo(() => ({
    down: () => { atDown.current = current.current },
    focus: () => { focusedAt.current = performance.now() },
    blur: () => { focusedAt.current = 0 },
    tap: () => {
      const next = !atDown.current
      if (next) {
        skipClose.current = true
        queueMicrotask(() => { skipClose.current = false })
      }
      set(next)
    },
  }), [set])
  return (
    <TapContext.Provider value={touch}>
      <TooltipPrimitive.Root data-slot="tooltip" open={open} onOpenChange={change} {...props} />
    </TapContext.Provider>
  )
}

function TooltipTrigger({
  onPointerDown,
  onClick,
  onFocus,
  onBlur,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Trigger>) {
  const context = React.useContext(TapContext)
  const touch = React.useRef(false)
  return (
    <TooltipPrimitive.Trigger
      data-slot="tooltip-trigger"
      onPointerDown={(event) => {
        touch.current = event.pointerType === "touch" || event.pointerType === "pen"
        if (touch.current) context?.down()
        onPointerDown?.(event)
      }}
      onFocus={(event) => {
        // Only keyboard focus scrolls unexpectedly; a pointer already has the trigger in view.
        if (event.currentTarget.matches(":focus-visible")) context?.focus()
        onFocus?.(event)
      }}
      onBlur={(event) => {
        context?.blur()
        onBlur?.(event)
      }}
      onClick={(event) => {
        onClick?.(event)
        // A trigger that keeps its tip open on click (it prevented the default
        // close) may have been scrolled into view by that same click.
        if (event.defaultPrevented) context?.focus()
        // Keyboard activation (detail 0) already opens on focus.
        if (touch.current && event.detail !== 0) context?.tap()
      }}
      {...props}
    />
  )
}

function TooltipContent({
  className,
  sideOffset = 0,
  // Keep tips off the screen edge on phones.
  collisionPadding = 8,
  children,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Content>) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        data-slot="tooltip-content"
        sideOffset={sideOffset}
        collisionPadding={collisionPadding}
        className={cn(
          "z-50 inline-flex w-fit max-w-xs origin-(--radix-tooltip-content-transform-origin) items-center gap-1.5 rounded-[8px] bg-(--chip-bg) px-2.5 py-1.5 text-xs text-(--chip-fg) shadow-[0_8px_24px_-8px_rgb(0_0_0/0.4)] has-data-[slot=kbd]:pr-1.5 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 **:data-[slot=kbd]:relative **:data-[slot=kbd]:isolate **:data-[slot=kbd]:z-50 **:data-[slot=kbd]:rounded-sm data-[state=delayed-open]:animate-in data-[state=delayed-open]:fade-in-0 data-[state=delayed-open]:zoom-in-95 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
          className
        )}
        {...props}
      >
        {children}
        <TooltipPrimitive.Arrow className="z-50 size-2.5 translate-y-[calc(-50%_-_2px)] rotate-45 rounded-[2px] bg-(--chip-bg) fill-(--chip-bg)" />
      </TooltipPrimitive.Content>
    </TooltipPrimitive.Portal>
  )
}

export { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger }
