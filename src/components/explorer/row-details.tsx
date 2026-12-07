"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight16Regular } from "@fluentui/react-icons";
import { Button } from "@/components/ui/button";
import { utcDateTime } from "@/lib/stellar-model";
import { cn } from "@/lib/utils";
import { CopyButton } from "./entity-controls";

/** A link inside a fact: an identifier or a number that opens its record. */
export const FACT_LINK =
  "rounded-sm font-mono tabular-nums outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring";

export interface Fact {
  label: ReactNode;
  value: ReactNode;
}

/** Labelled values on hairline rows; the label column holds its width so values align. */
export function Facts({
  rows,
  label,
  className,
  columns = false,
}: {
  rows: Fact[];
  label?: string;
  className?: string;
  /** Flow the rows into two columns when the list is at least 56rem wide. */
  columns?: boolean;
}) {
  return (
    // Every row carries its top hairline and the list is pulled up by it, so the
    // first row of each column starts clean without knowing which row that is.
    // Two columns by the list's own width, not the window's: a preview in a half-width card stays one column.
    <div className="@container/facts min-w-0 overflow-hidden">
      <dl
        aria-label={label}
        data-slot="facts"
        className={cn("-mt-px min-w-0", columns && "@min-[56rem]/facts:columns-2 @min-[56rem]/facts:gap-x-10", className)}
      >
        {rows.map((row, index) => (
          <div
            key={index}
            data-slot="fact"
            className="grid min-w-0 break-inside-avoid grid-cols-1 items-baseline gap-x-4 gap-y-0.5 border-t border-split/60 py-2.5 text-[0.8125rem] sm:grid-cols-[9.25rem_minmax(0,1fr)]"
          >
            <dt className="text-xs text-tertiary sm:text-[0.8125rem]">{row.label}</dt>
            <dd className="min-w-0 text-heading [overflow-wrap:anywhere]">{row.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/**
 * What an expanded list row shows, the same for every kind of record: its
 * facts on hairline rows (two columns when wide enough, as on the record pages),
 * any list of its parts, then the link to the record's own page. The row above already names the record, so there is no heading;
 * `label` names the region for assistive technology.
 */
export function RowDetails({
  label,
  facts,
  href,
  linkLabel,
  children,
  slot,
}: {
  label: string;
  facts?: Fact[];
  href?: string;
  /** The link's text: "Full transaction", "Full ledger". */
  linkLabel?: string;
  children?: ReactNode;
  slot?: string;
}) {
  return (
    <section aria-label={label} data-slot={slot} className="flex min-w-0 flex-col gap-3">
      {facts && facts.length > 0 && <Facts rows={facts} columns />}
      {children}
      {href && linkLabel && (
        <div className="flex">
          <Button variant="outline" size="sm" asChild>
            <Link href={href} prefetch={false}>
              {linkLabel}
              <ArrowRight16Regular data-icon="inline-end" />
            </Link>
          </Button>
        </div>
      )}
    </section>
  );
}

/** An exact time in a fact row. The row above shows the age. */
export function FactTime({ value }: { value: string | number }) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return <span className="text-tertiary">Unavailable</span>;
  return (
    <time dateTime={date.toISOString()} className="tabular-nums">
      {utcDateTime(value).replace(/ UTC$/, "")} <span className="text-tertiary">UTC</span>
    </time>
  );
}

/** An exact identifier, whole and wrapping, with its copy control. */
export function IdentifierValue({ value, label = "Copy identifier" }: { value: string; label?: string }) {
  return (
    <span className="inline-flex max-w-full items-center gap-2">
      <code className="min-w-0 break-all">{value}</code>
      <CopyButton value={value} label={label} iconOnly />
    </span>
  );
}
