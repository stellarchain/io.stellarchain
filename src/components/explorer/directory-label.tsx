"use client";

import { CheckmarkStarburst16Regular, Warning16Regular } from "@fluentui/react-icons";
import { Badge } from "@/components/ui/badge";
import { directoryDescription, directoryRisk, directoryRiskLabel, directoryRiskText, directoryVerified, type DirectoryEntry } from "@/lib/directory";
import { cn } from "@/lib/utils";

/** What a screen reader hears after a label: its mark, in words. */
function spoken(entry: DirectoryEntry) {
  const verified = directoryVerified(entry.verification);
  if (directoryRiskLabel(entry.label)) return verified ? " (warning label, verified)" : " (warning label)";
  // A risk flag under an ordinary name is said by its type.
  if (directoryRisk(entry)) return ` (flagged as ${directoryRiskText(entry).toLowerCase()})`;
  return verified ? " (verified)" : "";
}

/**
 * The mark beside a directory label. A verified label gets the tick. A label
 * that is itself a warning ("Scam", "Phishing") gets a warning mark instead,
 * verified or not: a tick beside "Scam" reads as an endorsement of the address,
 * when what was verified is the warning. So does a label of any wording whose
 * record carries a risk flag.
 */
export function DirectoryMark({ entry, className }: { entry: DirectoryEntry; className?: string }) {
  const risk = directoryRisk(entry);
  if (!risk && !directoryVerified(entry.verification)) return null;
  const Icon = risk ? Warning16Regular : CheckmarkStarburst16Regular;
  return <>
    <Icon aria-hidden="true" data-slot={risk ? "directory-warning" : undefined} className={cn("size-3.5 shrink-0", risk ? "text-ios-red" : "text-primary", className)} />
    <span className="sr-only">{spoken(entry)}</span>
  </>;
}

/** A directory label; unverified labels say so. What the label rests on reads on hover. */
export function DirectoryBadge({ entry, className, slot = "directory-label" }: {
  entry: DirectoryEntry;
  className?: string;
  /** The `data-slot` hook. A label repeated outside the record's identity, such as in a warning, takes its own. */
  slot?: string;
}) {
  const verified = directoryVerified(entry.verification), risk = directoryRisk(entry);
  // A flag under an ordinary name is named beside it: the name alone would not read as a warning.
  const flagged = risk && !directoryRiskLabel(entry.label) ? directoryRiskText(entry) : "";
  const Icon = risk ? Warning16Regular : CheckmarkStarburst16Regular;
  // The mark leads visually; what it means is spoken after the label.
  return <Badge variant="outline" className={cn("min-w-0 shrink gap-1", risk && "border-ios-red/50 text-ios-red", className)} title={directoryDescription(entry)} data-slot={slot} data-risk={risk || undefined}>
    {(risk || verified) && <Icon aria-hidden="true" className={cn("size-3 shrink-0", !risk && "text-primary")} />}
    <span className="truncate">{entry.label}{flagged && <span aria-hidden="true"> · {flagged}</span>}<span className="sr-only">{spoken(entry)}</span></span>
    {!verified && <span className="shrink-0 font-normal text-muted-foreground">· unverified</span>}
  </Badge>;
}
