"use client";

import { Person16Regular, Person20Regular, QuestionCircle20Regular } from "@fluentui/react-icons";
import { useState, type HTMLAttributes, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { directoryDescription, directoryRisk, directoryRiskLabel, directoryRiskText, directoryVerified, type DirectoryEntry } from "@/lib/directory";
import { cn } from "@/lib/utils";
import { IconChip } from "@/motion/widget";
import { HeroIdentifier } from "./page-header";

// The rosette is lucide's badge-check outline (ISC), filled, with its tick drawn over it.
const ROSETTE = "M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z";

/** The verified tick: a filled blue rosette with a white check, sized to sit beside a name. */
export function VerifiedTick({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" data-slot="verified-tick" className={cn("size-5 shrink-0", className)}>
      <path d={ROSETTE} fill="var(--ios-blue)" />
      <path d="m8.25 12.25 2.5 2.5 5-5.25" fill="none" stroke="#fff" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** The warning mark: a filled red triangle. It replaces the tick when the label is itself a warning. */
export function WarningMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" data-slot="name-warning" className={cn("size-5 shrink-0", className)}>
      <path d="M10.27 3.6a2 2 0 0 1 3.46 0l8.1 14a2 2 0 0 1-1.73 3H3.9a2 2 0 0 1-1.73-3Z" fill="var(--ios-red)" />
      <path d="M12 9.25v4.25" stroke="#fff" strokeWidth="2.25" strokeLinecap="round" />
      <circle cx="12" cy="16.9" r="1.3" fill="#fff" />
    </svg>
  );
}

/**
 * A mark beside a name that explains itself: on hover and focus, and on a tap,
 * since a touch screen has no hover. Its own empty title keeps the name's
 * native tooltip from stacking on top of this one.
 */
export function NameMark({ label, description, children, className }: { label: string; description: ReactNode; children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Tooltip open={open} onOpenChange={setOpen}>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          title=""
          onClick={(event) => {
            event.preventDefault();
            setOpen(true);
          }}
          className={cn("inline-flex shrink-0 items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring", className)}
        >
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom" align="start" className="max-w-72">
        {description}
      </TooltipContent>
    </Tooltip>
  );
}

/**
 * The avatar of a record that has no identicon or asset icon of its own (a
 * ledger, a transaction): its kind's icon on a 48px tile in the kind's tint,
 * the same pair its widgets use.
 */
export function KindTile({ tint, children }: { tint: string; children: ReactNode }) {
  return (
    <IconChip tint={tint} className="size-12 rounded-[15px] text-[24px] @max-[419px]:size-12 @max-[419px]:text-[24px]">
      {children}
    </IconChip>
  );
}

const PERSONAL = "Personal label — stored only in this browser. This is not a public verification.";

/** Who has named a record, as the parts of a header's first line. */
export interface EntityName {
  title: ReactNode;
  titleLabel?: string;
  titleClassName?: string;
  mark: ReactNode;
  nameProps?: HTMLAttributes<HTMLDivElement> & Record<`data-${string}`, string | undefined>;
  /** A personal label shown beside a directory label it does not replace. */
  badge?: ReactNode;
  /** False when nobody has named the record and its identifier is the title. */
  named: boolean;
}

/**
 * The name a header leads with, and the one mark that says who vouches for it:
 * the StellarChain Directory's label (a tick when verified, a warning when the
 * label is itself a warning, "unverified" otherwise), else the reader's own
 * label, else the identifier and a question mark. A directory label wins over a
 * personal one, so a warning is never hidden behind a private name.
 */
export function entityName({ noun, id, listed, personal, directoryUnavailable = false }: {
  /** What the record is, in a sentence: "account", "contract". */
  noun: string;
  id: string;
  listed: DirectoryEntry | null | undefined;
  personal?: string;
  directoryUnavailable?: boolean;
}): EntityName {
  if (listed) {
    // A risk flag warns under any label; a risk word as the label is the legacy form of the same warning.
    const verified = directoryVerified(listed.verification), risk = directoryRisk(listed);
    const spoken = directoryRiskLabel(listed.label) ? (verified ? " (warning label, verified)" : " (warning label)")
      : risk ? ` (flagged as ${directoryRiskText(listed).toLowerCase()})` : verified ? " (verified)" : "";
    return {
      title: listed.label,
      titleClassName: risk ? "text-ios-red" : undefined,
      nameProps: { "data-slot": "directory-label", "data-risk": risk ? "true" : undefined, title: directoryDescription(listed) },
      mark: (
        <>
          {risk || verified ? (
            <NameMark label="Directory label information" description={directoryDescription(listed)}>
              {risk ? <WarningMark /> : <VerifiedTick />}
            </NameMark>
          ) : (
            <NameMark label="Unverified directory label information" description={directoryDescription(listed)} className="text-[0.8125rem] font-medium text-tertiary">
              <span aria-hidden="true">· unverified</span>
            </NameMark>
          )}
          {spoken && <span className="sr-only">{spoken}</span>}
        </>
      ),
      badge: personal ? (
        <Badge variant="outline" className="min-w-0 shrink gap-1" title={`${personal} · Personal label · stored in this browser`}>
          <Person16Regular aria-hidden="true" className="size-3 shrink-0" />
          <span className="truncate">{personal}</span>
        </Badge>
      ) : undefined,
      named: true,
    };
  }
  if (personal)
    return {
      title: personal,
      mark: (
        <NameMark label="Personal label information" description={PERSONAL}>
          <Person20Regular aria-hidden="true" className="size-[18px] text-tertiary" />
        </NameMark>
      ),
      named: true,
    };
  const unknown = directoryUnavailable
    ? `Directory labels are unavailable right now. An unlabelled ${noun} is not known to be safe.`
    : `Unknown — the StellarChain Directory has no label for this ${noun}. This does not mean safe.`;
  return {
    title: <HeroIdentifier value={id} chars={8} />,
    titleLabel: `${noun[0].toUpperCase()}${noun.slice(1)} ${id}`,
    titleClassName: "font-mono text-[1.0625rem] sm:text-[1.1875rem]",
    mark: (
      <NameMark label={`Unknown ${noun} label`} description={unknown}>
        <QuestionCircle20Regular aria-hidden="true" className="size-[18px] text-tertiary" />
      </NameMark>
    ),
    named: false,
  };
}
