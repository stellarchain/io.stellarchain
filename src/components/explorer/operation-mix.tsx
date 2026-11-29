"use client";
import { operationFamily, operationTag } from "@/lib/entity-breakdown";
import { number } from "@/lib/stellar-model";
import { cn } from "@/lib/utils";

/** Stellar caps a transaction at 100 operations. */
export const MAX_OPERATIONS = 100;

const FAMILIES = [
  { key: "payments", label: "Payments", color: "var(--color-chart-1)" },
  { key: "trading", label: "Trading", color: "var(--color-chart-2)" },
  { key: "contracts", label: "Soroban", color: "var(--color-contract)" },
  { key: "configuration", label: "Config", color: "var(--color-chart-4)" },
] as const;

export interface MixSegment {
  key: string;
  label: string;
  color: string;
  count: number;
}

/** Operations grouped by family, in a fixed order, empty families dropped. */
export function operationMix(operations: readonly { type: string }[]): MixSegment[] {
  const counts = new Map<string, number>();
  for (const op of operations) {
    const family = operationFamily(op.type);
    counts.set(family, (counts.get(family) ?? 0) + 1);
  }
  return FAMILIES.map((family) => ({
    ...family,
    count: counts.get(family.key) ?? 0,
  })).filter((segment) => segment.count > 0);
}

/**
 * Compact operations meter for a row: a short bar showing the family mix when
 * the operations are known, otherwise how much of the 100-operation limit the
 * transaction uses, followed by the count.
 */
export function OperationMeter({
  count,
  operations,
  className,
  labelled = false,
}: {
  count: number;
  operations?: readonly { type: string }[];
  className?: string;
  /** Name the largest family beside the count, when the operations are known. */
  labelled?: boolean;
}) {
  const mix = operations?.length ? operationMix(operations) : [];
  const lead = labelled && mix.length ? mix.reduce((a, b) => (b.count > a.count ? b : a)) : null;
  const total = mix.reduce((sum, segment) => sum + segment.count, 0);
  const title = mix.length
    ? mix.map((s) => `${s.count} ${s.label.toLowerCase()}`).join(" · ")
    : `${number(count)} of ${MAX_OPERATIONS} possible operations`;
  return (
    <span
      className={cn("inline-flex shrink-0 items-center gap-1.5", className)}
      title={title}
    >
      <span
        className="flex h-1.5 w-12 overflow-hidden rounded-full bg-muted"
        aria-hidden="true"
      >
        {mix.length ? (
          mix.map((segment) => (
            <span
              key={segment.key}
              className="h-full"
              style={{
                width: `${(segment.count / total) * 100}%`,
                background: segment.color,
              }}
            />
          ))
        ) : (
          <span
            className="h-full rounded-full bg-primary"
            style={{
              width: `${Math.max(10, Math.min(100, (count / MAX_OPERATIONS) * 100))}%`,
            }}
          />
        )}
      </span>
      <span className="tabular-nums">
        {number(count)} {count === 1 ? "op" : "ops"}
      </span>
      {lead && (
        <span className="hidden text-foreground min-[22.5rem]:inline" data-slot="activity-operation-family">
          {/* One operation is named for itself: a family name would call an account creation a payment. */}
          {count === 1 && operations?.length === 1 ? operationTag(operations[0].type) : lead.label}
        </span>
      )}
    </span>
  );
}
