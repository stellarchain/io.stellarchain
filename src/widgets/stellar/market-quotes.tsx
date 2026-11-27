"use client";

import { DataPie20Filled } from "@fluentui/react-icons";
import { marketAssetGroup, type AssetMarket, type MarketAssetGroup } from "@/lib/asset-markets";
import { number } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { SplitBar } from "./_markets-parts";
import { Placeholder } from "./_parts";

const GROUPS: { key: MarketAssetGroup; label: string; color: string }[] = [
  { key: "xlm", label: "XLM", color: "var(--ios-yellow)" },
  { key: "usdc", label: "USDC", color: "var(--ios-blue)" },
  { key: "other", label: "Other", color: "var(--ios-indigo)" },
];

/** Stellar · medium. XLM, Circle USDC and other quotes as counts and a split bar. */
export function MarketQuotesWidget({ index, rows, loading }: { index?: number; rows: readonly AssetMarket[]; loading: boolean }) {
  const counts = { xlm: 0, usdc: 0, other: 0 };
  for (const row of rows) counts[marketAssetGroup(row.counter_asset)]++;
  const parts = GROUPS.map((group) => ({ ...group, value: counts[group.key] }));
  return (
    <Widget size="medium" index={index} animateEntrance={false} label="Quote assets of the loaded pairs">
      <WidgetHeader icon={<DataPie20Filled />} tint="var(--ios-purple)" title="Quote assets" subtitle={loading ? "Loaded pairs by quote" : `${number(rows.length)} loaded pairs by quote`} />
      {loading ? (
        <Placeholder className="mt-auto h-16 w-full rounded-xl" />
      ) : (
        <>
          <dl className="my-auto grid grid-cols-3 gap-2">
            {parts.map((part) => (
              <div key={part.key} className="flex min-w-0 flex-col gap-1">
                <dt className="flex items-center gap-1.5 text-[11px] leading-[18px] text-tertiary">
                  <span aria-hidden="true" className="size-1.5 rounded-full" style={{ background: part.color }} />
                  {part.label}
                </dt>
                <dd className="flex items-baseline gap-1.5 text-[22px] leading-none font-semibold tracking-tight text-heading tabular">
                  {number(part.value)}
                  <span className="text-[11px] font-medium tracking-normal text-tertiary tabular">{rows.length ? `${Math.round((part.value / rows.length) * 100)}%` : ""}</span>
                </dd>
              </div>
            ))}
          </dl>
          <SplitBar className="mt-3 h-2.5" parts={parts} animated={false} />
        </>
      )}
    </Widget>
  );
}
