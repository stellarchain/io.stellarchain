"use client";

import { BadgeCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { directoryDescription, directoryVerified, type DirectoryEntry } from "@/lib/directory";
import { cn } from "@/lib/utils";

/** The mark beside a verified directory label; screen readers hear "(verified)". */
export function DirectoryMark({ entry, className }: { entry: DirectoryEntry; className?: string }) {
  if (!directoryVerified(entry.verification)) return null;
  return <>
    <BadgeCheck aria-hidden="true" className={cn("size-3.5 shrink-0 text-primary", className)} />
    <span className="sr-only"> (verified)</span>
  </>;
}

/** A directory label; unverified labels say so. What the label rests on reads on hover. */
export function DirectoryBadge({ entry, className }: { entry: DirectoryEntry; className?: string }) {
  const verified = directoryVerified(entry.verification);
  // The mark leads visually; "verified" is spoken after the label.
  return <Badge variant="outline" className={cn("min-w-0 shrink gap-1", className)} title={directoryDescription(entry)} data-slot="directory-label">
    {verified && <BadgeCheck aria-hidden="true" className="size-3 shrink-0 text-primary" />}
    <span className="truncate">{entry.label}{verified && <span className="sr-only"> (verified)</span>}</span>
    {!verified && <span className="shrink-0 font-normal text-muted-foreground">· unverified</span>}
  </Badge>;
}
