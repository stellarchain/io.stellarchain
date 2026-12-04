"use client";

import { PeopleAdd20Filled } from "@fluentui/react-icons";
import { useState } from "react";
import { NavigationLink } from "@/components/explorer/navigation-link";
import { useAccountCreated } from "@/hooks/use-account-created";
import { shorten } from "@/lib/stellar-model";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { HERO, META, Placeholder, StatusPill, UNIT } from "./_parts";

const STATE_BADGE: Record<"exists" | "merged" | "unknown", { label: string; className: string }> = {
  exists: { label: "Active", className: "bg-ios-green/15 text-ios-green" },
  merged: { label: "Merged", className: "bg-fill-tertiary text-secondary" },
  unknown: { label: "Unknown", className: "bg-ios-orange/15 text-ios-orange" },
};

function formatXlmAmount(value: string): string {
  const num = Number(value);
  if (!Number.isFinite(num)) return value;
  return num.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

export function AccountCreatedWidget({
  index,
  id,
  className,
}: {
  index?: number;
  id: string;
  className?: string;
}) {
  const [order, setOrder] = useState<"desc" | "asc">("desc");
  const { data, error, loading } = useAccountCreated(id, { limit: 12, order });

  const complete = data?.coverage.complete ?? false;

  return (
    <Widget size="large" index={index} className={className} label="Accounts it created">
      <WidgetHeader
        icon={<PeopleAdd20Filled />}
        tint="var(--ios-indigo)"
        title="Accounts it created"
        subtitle={
          data
            ? `Observation #${data.observationLedger.toLocaleString("en-US")} · by creation date`
            : "Create-account funding operations from Orion"
        }
        extra={
          <div className="flex items-center gap-1.5">
            {data ? (
              <StatusPill tone={complete ? "green" : "yellow"} live={complete}>
                {complete ? "Complete" : "Partial"}
              </StatusPill>
            ) : null}
            <button
              type="button"
              onClick={() => setOrder(prev => (prev === "desc" ? "asc" : "desc"))}
              className="h-5 rounded-full bg-fill-tertiary px-2 text-[10px] font-semibold text-secondary transition-colors hover:bg-fill-secondary hover:text-heading"
              title="Toggle newest or earliest creations"
            >
              {order === "desc" ? "Newest" : "Earliest"}
            </button>
          </div>
        }
      />

      <div className="mt-3 flex min-h-0 flex-1 flex-col gap-3">
        {loading ? (
          <div className="flex flex-col gap-2">
            <Placeholder className="h-8 w-24" />
            <Placeholder className="h-4 w-3/4" />
            <Placeholder className="h-28 w-full" />
          </div>
        ) : error ? (
          <div className="flex flex-1 items-center justify-between gap-2">
            <p className={META}>{error}</p>
            <StatusPill tone="neutral">Unavailable</StatusPill>
          </div>
        ) : !data ? null : (
          <>
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <div className="flex items-baseline gap-1.5">
                  <AnimatedNumber value={data.summary.creation_events_count} className={HERO} />
                  <span className={UNIT}>
                    {data.summary.creation_events_count === 1 ? "creation" : "creations"}
                  </span>
                </div>
                <p className={META}>
                  {data.summary.distinct_accounts_count.toLocaleString("en-US")} distinct ·{" "}
                  {data.summary.existing_count.toLocaleString("en-US")} active ·{" "}
                  {data.summary.merged_count.toLocaleString("en-US")} merged ·{" "}
                  {formatXlmAmount(data.summary.total_starting_balance)} XLM funded
                </p>
              </div>
              {!complete && data.coverage.reason ? (
                <p className="max-w-full truncate text-[10px] text-ios-orange" title={data.coverage.reason}>
                  {data.coverage.reason}
                </p>
              ) : null}
            </div>

            {data.records.length === 0 ? (
              <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-[var(--ant-color-split)] px-3 py-6 text-center text-[12px] text-tertiary">
                No create-account operations observed for this account.
              </div>
            ) : (
              <ul className="divide-y divide-[var(--ant-color-split)] overflow-y-auto pr-1" aria-label="Created accounts">
                {data.records.map(record => {
                  const badge = STATE_BADGE[record.state];
                  return (
                    <li key={record.lifetime_id} className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <NavigationLink
                            href={`/accounts/${record.account_id}`}
                            className="truncate font-mono text-[12px] font-medium text-heading hover:underline"
                          >
                            {shorten(record.account_id, 6)}
                          </NavigationLink>
                          <span className={cn("rounded-full px-1.5 py-0.5 text-[10px] font-semibold", badge.className)}>
                            {badge.label}
                          </span>
                        </div>
                        <p className={META}>
                          Ledger #{record.ledger_sequence.toLocaleString("en-US")} · {record.closed_at.slice(0, 10)}
                        </p>
                      </div>
                      <div className="shrink-0 text-right text-[12px] font-medium text-heading tabular">
                        {formatXlmAmount(record.starting_balance)} <span className="text-[10px] text-tertiary">XLM</span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </div>
    </Widget>
  );
}
