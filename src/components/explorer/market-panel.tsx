import type { ComponentProps } from "react";
import { Card, CardHeader } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/** Market page cards: they fill their grid cell, so cards in one row share a height. */
export function MarketPanel({ className, ...props }: ComponentProps<typeof Card>) {
  return <Card className={cn("min-w-0 flex-1 gap-0 py-0 [--card-spacing:var(--explorer-section-gap)]", className)} {...props} />;
}

/** One header rule for every market card: 56px minimum, 16px inset, a bottom border. */
export function MarketPanelHeader({ className, ...props }: ComponentProps<typeof CardHeader>) {
  return <CardHeader className={cn("flex min-h-14 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b px-4 py-3", className)} {...props} />;
}
