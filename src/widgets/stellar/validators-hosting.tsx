"use client";

import { Globe20Filled } from "@fluentui/react-icons";
import { useState } from "react";
import { useDirectory } from "@/hooks/use-directory";
import { ACTIVE_QUORUM_REGISTRY } from "@/lib/quorum-registry";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { META, Placeholder, StatusPill } from "./_parts";

interface Bucket {
  name: string;
  count: number;
  share: number;
}

const REGION_NAMES = typeof Intl !== "undefined" && typeof Intl.DisplayNames === "function"
  ? new Intl.DisplayNames(["en"], { type: "region" })
  : null;

function formatCountry(code: string | null | undefined): string {
  if (!code) return "Unknown";
  try {
    return REGION_NAMES?.of(code) ?? code;
  } catch {
    return code;
  }
}

function topBuckets(counts: Map<string, number>, total: number, limit = 5): Bucket[] {
  if (total <= 0) return [];
  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const head = sorted.slice(0, limit).map(([name, count]) => ({ name, count, share: (count / total) * 100 }));
  const restCount = sorted.slice(limit).reduce((sum, [, count]) => sum + count, 0);
  if (restCount > 0) head.push({ name: "Other", count: restCount, share: (restCount / total) * 100 });
  return head;
}

export function ValidatorsHostingWidget({ index, className }: { index?: number; className?: string }) {
  const [groupBy, setGroupBy] = useState<"provider" | "country">("provider");
  const directory = useDirectory();
  const dirLoading = !directory.index && !directory.error;
  const dirUnavailable = !directory.index && Boolean(directory.error);

  const knownKeys = ACTIVE_QUORUM_REGISTRY
    ? ACTIVE_QUORUM_REGISTRY.organisations.flatMap(org => org.validators.map(v => v.key))
    : (directory.index?.validators.map(v => v.address) ?? []);

  const providerCounts = new Map<string, number>();
  const countryCounts = new Map<string, number>();
  let mapped = 0;
  let reviewedAt = "";

  for (const key of knownKeys) {
    const hosting = directory.index?.addressesById.get(key)?.validator;
    if (hosting) {
      mapped++;
      if (hosting.reviewed_at > reviewedAt) reviewedAt = hosting.reviewed_at;
    }
    const provider = hosting?.hosting_provider?.trim() || "Unknown";
    const country = formatCountry(hosting?.country);
    providerCounts.set(provider, (providerCounts.get(provider) ?? 0) + 1);
    countryCounts.set(country, (countryCounts.get(country) ?? 0) + 1);
  }

  const total = knownKeys.length;
  const rows = groupBy === "provider" ? topBuckets(providerCounts, total, 4) : topBuckets(countryCounts, total, 4);

  return (
    <Widget size="medium" index={index} className={className} label="Where validators run">
      <WidgetHeader
        icon={<Globe20Filled />}
        tint="var(--ios-indigo)"
        title="Where validators run"
        subtitle={
          dirLoading
            ? "Reading Directory hosting metadata…"
            : `${mapped} of ${total} mapped${reviewedAt ? ` · ${reviewedAt}` : ""}`
        }
        extra={
          <div className="flex items-center gap-1" role="group" aria-label="Validator grouping">
            {(["provider", "country"] as const).map(mode => (
              <button
                key={mode}
                type="button"
                aria-pressed={groupBy === mode}
                onClick={() => setGroupBy(mode)}
                className={cn(
                  "h-5 rounded-full px-2 text-[10px] font-semibold capitalize transition-colors",
                  groupBy === mode
                    ? "bg-ios-indigo text-white"
                    : "bg-fill-tertiary text-secondary hover:bg-fill-secondary hover:text-heading",
                )}
              >
                {mode === "provider" ? "Providers" : "Countries"}
              </button>
            ))}
          </div>
        }
      />

      <div className="mt-2.5 flex min-h-0 flex-1 flex-col justify-between gap-1.5">
        {dirLoading ? (
          <div className="flex flex-col gap-2">
            <Placeholder className="h-4 w-full" />
            <Placeholder className="h-4 w-5/6" />
            <Placeholder className="h-4 w-4/6" />
          </div>
        ) : dirUnavailable || total === 0 ? (
          <div className="flex flex-1 items-center justify-between gap-2">
            <p className={META}>{dirUnavailable ? "Directory hosting metadata unavailable." : "No active quorum validators found."}</p>
            <StatusPill tone="neutral">Unavailable</StatusPill>
          </div>
        ) : (
          <ul className="flex flex-col gap-1.5" aria-label={groupBy === "provider" ? "Validator hosting providers" : "Validator countries"}>
            {rows.map(item => (
              <li key={item.name} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 text-[11px]">
                <div className="min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium text-heading">{item.name}</span>
                    <span className="shrink-0 text-tertiary tabular">
                      {item.count} ({Math.round(item.share)}%)
                    </span>
                  </div>
                  <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-fill-tertiary">
                    <div
                      className="h-full rounded-full bg-ios-indigo"
                      style={{ width: `${Math.max(4, Math.min(100, item.share))}%` }}
                    />
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Widget>
  );
}
