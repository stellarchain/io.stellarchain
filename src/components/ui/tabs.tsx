"use client";

import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
import { Tabs as TabsPrimitive } from "radix-ui";

function Tabs({
  className,
  orientation = "horizontal",
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Root>) {
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      data-orientation={orientation}
      className={cn(
        "group/tabs flex min-w-0 gap-(--explorer-control-gap) data-horizontal:flex-col",
        className,
      )}
      {...props}
    />
  );
}

const tabsListVariants = cva(
  "group/tabs-list inline-flex w-fit items-center justify-center gap-px rounded-[10px] bg-fill-tertiary p-[3px] text-tertiary group-data-horizontal/tabs:h-8 group-data-vertical/tabs:h-fit group-data-vertical/tabs:flex-col",
  {
    variants: {
      variant: {
        default: "",
        line: "",
      },
    },
    defaultVariants: {
      variant: "line",
    },
  },
);

function TabsList({
  className,
  variant = "line",
  ...props
}: React.ComponentProps<typeof TabsPrimitive.List> &
  VariantProps<typeof tabsListVariants>) {
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      data-variant={variant}
      className={cn(tabsListVariants({ variant }), className)}
      {...props}
    />
  );
}

// The kit's segmented control: the selection is a raised thumb inside the track.
export const tabsTriggerClassName = cn(
  "relative inline-flex h-[26px] min-w-0 max-w-full flex-none items-center justify-center gap-1.5 rounded-[7px] px-3 text-[0.8125rem] font-medium whitespace-nowrap text-secondary outline-none transition-[color,background-color,box-shadow] duration-mid ease-out group-data-vertical/tabs:w-full group-data-vertical/tabs:justify-start hover:text-heading focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  "data-active:bg-widget-surface data-active:font-semibold data-active:text-heading data-active:shadow-[0_1px_3px_0_rgb(0_0_0/0.12),0_0_0_0.5px_rgb(0_0_0/0.04)] aria-[current=page]:bg-widget-surface aria-[current=page]:font-semibold aria-[current=page]:text-heading aria-[current=page]:shadow-[0_1px_3px_0_rgb(0_0_0/0.12),0_0_0_0.5px_rgb(0_0_0/0.04)]",
  "dark:data-active:bg-fill dark:data-active:shadow-none dark:aria-[current=page]:bg-fill dark:aria-[current=page]:shadow-none",
);

function TabsTrigger({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      className={cn(tabsTriggerClassName, className)}
      {...props}
    />
  );
}

function TabsContent({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      data-slot="tabs-content"
      className={cn("min-w-0 flex-1 text-sm outline-none", className)}
      {...props}
    />
  );
}

export { Tabs, TabsList, TabsTrigger, TabsContent, tabsListVariants };
