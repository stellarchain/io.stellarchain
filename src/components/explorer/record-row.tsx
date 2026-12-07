"use client";

import type { ComponentProps, ReactNode } from "react";
import { ChevronDown16Regular } from "@fluentui/react-icons";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";

type DataAttributes = {
  [name: `data-${string}`]: string | number | boolean | undefined;
};

export interface RecordRowProps {
  /** Primary identifier. It carries the row's stretched link. */
  identity: ReactNode;
  status?: ReactNode;
  /** Secondary facts. They sit on their own line on small screens. */
  meta?: ReactNode;
  /** Facts before the expand control on the right. */
  trailing?: ReactNode;
  /** Expanded content. The row is collapsible only when this is set. */
  details?: ReactNode;
  toggleLabel?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  itemProps?: ComponentProps<"li"> & DataAttributes;
  /** The row just arrived at the top of a live list. */
  fresh?: boolean;
}

export function RecordRow({
  identity,
  status,
  meta,
  trailing,
  details,
  toggleLabel,
  open,
  onOpenChange,
  itemProps,
  fresh = false,
}: RecordRowProps) {
  const { className, ...item } = itemProps ?? {};
  // When a row has details, clicking anywhere on it expands it (like the
  // operation rows). Links and buttons inside stay clickable above the
  // invisible full-row trigger; the chevron is the labelled, focusable one.
  const zone = details
    ? "relative z-10 pointer-events-none [&_a]:pointer-events-auto [&_button]:pointer-events-auto"
    : "";
  const row = (
    <li
      {...item}
      className={cn(
        "group/record min-w-0",
        details && "cursor-pointer",
        fresh && "row-fresh",
        className,
      )}
    >
      {/* The header carries the hover and open tint, as an operation row's does; details sit on the list's own surface. */}
      <div className="relative grid min-h-14 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0 px-3 py-1 text-xs transition-colors hover:bg-fill-quaternary group-data-[state=open]/record:bg-fill-quaternary sm:min-h-11 sm:py-2 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
        {details && (
          <CollapsibleTrigger asChild>
            <button
              type="button"
              tabIndex={-1}
              aria-hidden="true"
              className="absolute inset-0 cursor-pointer outline-none"
            />
          </CollapsibleTrigger>
        )}
        <div className={cn("flex min-w-0 items-center gap-2", zone)}>
          {identity}
          {status}
        </div>
        <div
          className={cn(
            "col-start-1 row-start-2 flex min-w-0 items-center gap-2 text-muted-foreground sm:col-start-2 sm:row-start-1",
            zone,
          )}
        >
          {meta}
        </div>
        <div
          className={cn(
            "col-start-2 row-span-2 row-start-1 flex shrink-0 items-center gap-3 text-muted-foreground sm:col-start-3 sm:row-span-1",
            zone,
          )}
        >
          {trailing}
          {details && (
            <CollapsibleTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                className="relative z-10"
                aria-label={toggleLabel}
              >
                <ChevronDown16Regular className="transition-transform duration-200 group-data-[state=open]/record:rotate-180" />
              </Button>
            </CollapsibleTrigger>
          )}
        </div>
      </div>
      {details && (
        <CollapsibleContent className="min-w-0 overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down">
          <div className="px-3 pt-1 pb-3">{details}</div>
        </CollapsibleContent>
      )}
    </li>
  );
  return details ? (
    <Collapsible asChild open={open} onOpenChange={onOpenChange}>
      {row}
    </Collapsible>
  ) : (
    row
  );
}
