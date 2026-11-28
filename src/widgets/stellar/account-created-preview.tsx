"use client";

import { PeopleAdd20Filled } from "@fluentui/react-icons";
import { formatAccountBalance } from "@/lib/account-balances";
import { PREVIEW_ACCOUNT_CREATED } from "@/lib/preview/accounts";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { SegmentBar, type Segment } from "./_accounts-parts";
import { HERO, PreviewPill, UNIT } from "./_parts";

/**
 * Stellar · large · PREVIEW (R-ACC-5). The accounts this account created: how
 * many, how many still exist against merged away, creations per month and the
 * latest ones. The live "Origin" widget reads one creator at a time from an
 * account's earliest operation; listing every account an address created
 * needs an index by creator. Sample data until Orion serves it; see
 * docs/ORION-DATA-REQUIREMENTS.md.
 */
export function AccountCreatedPreviewWidget({ index }: { index?: number }) {
  const data = PREVIEW_ACCOUNT_CREATED;
  const peak = Math.max(...data.perMonth);
  const split: Segment[] = [
    { key: "existing", label: "Still exist", value: data.existing, color: "var(--ios-indigo)" },
    { key: "merged", label: "Merged away", value: data.merged, color: "var(--ant-color-text-quaternary)" },
  ];
  return (
    <Widget size="large" index={index} label="Accounts it created, preview with sample data">
      <WidgetHeader icon={<PeopleAdd20Filled />} tint="var(--ios-indigo)" title="Accounts it created" subtitle={data.period + " · by creation date"} extra={<PreviewPill requirement="R-ACC-5" />} />
      <div className="mt-3 flex items-end justify-between gap-3">
        <div className="flex min-w-0 items-baseline gap-1.5">
          <span className={HERO}>{data.created}</span>
          <span className={UNIT}>accounts</span>
        </div>
        {/* Creations per month, oldest first. */}
        <div className="flex h-9 w-[46%] shrink-0 items-end gap-[3px]" role="img" aria-label="Sample creations per month over twelve months">
          {data.perMonth.map((count, i) => (
            <span key={data.months[i]} title={`${data.months[i]}: ${count} created`} className="min-w-0 flex-1 rounded-[2px] bg-ios-indigo/70" style={{ height: `${Math.max(8, (count / peak) * 100)}%` }} />
          ))}
        </div>
      </div>
      <div className="mt-3 flex flex-col gap-2">
        <SegmentBar segments={split} className="h-2" />
        <dl className="flex justify-between gap-3 text-[12px] leading-none">
          {split.map((part) => (
            <div key={part.key} className="flex items-center gap-1.5">
              <span className="size-2 rounded-full" style={{ background: part.color }} aria-hidden />
              <dt className="text-secondary">{part.label}</dt>
              <dd className="font-semibold text-heading tabular">{part.value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <ul className="mt-2 flex min-h-0 flex-1 flex-col" aria-label="Sample accounts created most recently">
        {data.latest.map((row, i) => (
          <li key={row.account} className={cn("flex max-h-[48px] min-h-[26px] flex-1 items-center gap-2 text-[12px] leading-none", i > 0 && "border-t-[0.5px] border-split")}>
            <span className="min-w-0 flex-1 truncate font-mono text-secondary">{row.account}</span>
            <span className="shrink-0 text-tertiary tabular">{row.when}</span>
            <span className="w-[64px] shrink-0 text-right font-semibold text-heading tabular" title={row.startingBalance + " XLM starting balance"}>
              {formatAccountBalance(row.startingBalance)} XLM
            </span>
            <span className={cn("w-[46px] shrink-0 text-right text-[11px]", row.state === "exists" ? "text-secondary" : "text-tertiary")}>{row.state}</span>
          </li>
        ))}
      </ul>
      <p className="mt-1 truncate text-[11px] leading-[18px] text-tertiary" title={data.startingBalance + " XLM"}>
        Started with {formatAccountBalance(data.startingBalance)} XLM in total
      </p>
    </Widget>
  );
}
