"use client";

import { ChevronRight16Regular, Clock16Regular, LockClosed16Regular, Timer20Filled } from "@fluentui/react-icons";
import Link from "next/link";
import type { BalanceInsight } from "@/lib/claimable-insights";
import { assetCode } from "@/lib/explorer-discovery";
import { compact, number, shorten, utcDateTime } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { claimUntil, type ClaimModel } from "./_claims-parts";
import { Placeholder } from "./_parts";

const TEXT = { closes: "Claim window closes", opens: "Unlocks for recipient" };

/**
 * Stellar · large, a full row of one cell's height on six columns. The next
 * claim windows to close and balances to unlock among those in view, each a
 * link to its balance with how long is left.
 */
export function ClaimUpcomingWidget({ index, model, now }: { index?: number; model: ClaimModel | null; now: number }) {
  const rows: { balance: BalanceInsight; kind: "closes" | "opens"; at: number }[] = model
    ? [...model.closingSoon.map((balance) => ({ balance, kind: "closes" as const, at: balance.closesAt! })), ...model.unlockingSoon.map((balance) => ({ balance, kind: "opens" as const, at: balance.opensAt! }))]
        .sort((a, b) => a.at - b.at)
        .slice(0, 6)
    : [];
  return (
    <Widget size="large" index={index} label="Upcoming deadlines" className="@min-[1256px]:col-span-6 @min-[1256px]:row-span-1">
      <WidgetHeader
        icon={<Timer20Filled />}
        tint="var(--ios-orange)"
        title={<h2 className="inline">Upcoming deadlines</h2>}
        subtitle={model ? `Next to close or unlock · ${number(model.reclaimable)} balances give the sponsor a claim window` : "Claim windows closing and balances unlocking next"}
      />
      {!model ? (
        <Placeholder className="mt-3 min-h-0 w-full flex-1 rounded-xl" />
      ) : rows.length === 0 ? (
        <p className="my-auto text-[12px] leading-[18px] text-tertiary">No upcoming recipient deadlines in this sample.</p>
      ) : (
        <ol className="mt-2 grid min-h-0 flex-1 auto-rows-fr grid-cols-1 gap-x-4 overflow-hidden @min-[1256px]:grid-cols-3">
          {rows.map(({ balance, kind, at }) => {
            const Icon = kind === "closes" ? Clock16Regular : LockClosed16Regular;
            return (
              <li key={balance.id + kind} className="min-h-0 min-w-0 border-t-[0.5px] border-split first:border-t-0 @min-[1256px]:nth-[-n+3]:border-t-0">
                <Link
                  href={"/claimable-balances/" + balance.id}
                  prefetch={false}
                  className="group flex h-full max-h-14 min-h-11 min-w-0 items-center gap-2.5 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ios-blue focus-visible:ring-inset"
                >
                  <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-fill-tertiary text-secondary">
                    <Icon />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-[13px] leading-[18px] font-semibold text-heading group-hover:underline">
                      {compact(balance.amount)} {assetCode(balance.asset)}
                    </span>
                    <span className="truncate text-[11px] leading-4 text-tertiary">
                      {TEXT[kind]} · {shorten(balance.id.slice(8), 4)}
                    </span>
                  </span>
                  <span
                    className="flex shrink-0 items-center gap-0.5 text-[12px] font-medium text-secondary tabular"
                    title={Number.isFinite(new Date(at).getTime()) ? utcDateTime(at) : "Deadline exceeds the supported calendar range; exact predicate is available in balance details."}
                  >
                    {claimUntil(at, now)}
                    <ChevronRight16Regular aria-hidden="true" className="text-tertiary" />
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
      )}
    </Widget>
  );
}
