"use client";

import { Stack20Filled } from "@fluentui/react-icons";
import Link from "next/link";
import { PairIcons } from "@/components/explorer/market-ui";
import { feeLabel, poolLiquidity } from "@/components/explorer/pool-directory-ui";
import type { PoolDirectoryRow } from "@/lib/pool-directory";
import { Widget, WidgetHeader } from "@/motion/widget";
import { RankRow } from "./_markets-parts";
import { Placeholder } from "./_parts";

/** Stellar · large. The six largest pools in view by estimated liquidity: icon pair, the pool as a link over its fee and trustlines, its estimate and its share of the view as a bar. */
export function PoolLeadersWidget({ index, rows, total, loading }: { index?: number; rows: PoolDirectoryRow[]; total: number | null; loading: boolean }) {
  const ranked = rows
    .filter((row) => row.liquidity !== null && row.liquidity > 0)
    .sort((a, b) => b.liquidity! - a.liquidity!)
    .slice(0, 6);
  return (
    <Widget size="large" index={index} label="Largest pools in this view">
      <WidgetHeader icon={<Stack20Filled />} tint="var(--ios-teal)" title="Largest pools" subtitle="By estimated liquidity, in USD" />
      {loading ? (
        <div role="status" aria-label="Loading the largest pools" className="mt-4 flex flex-1 flex-col justify-between">
          {[0, 1, 2, 3, 4, 5].map((row) => (
            <Placeholder key={row} className="h-7 w-full" />
          ))}
        </div>
      ) : ranked.length && total ? (
        <ol className="mt-2 flex min-h-0 flex-1 flex-col overflow-hidden">
          {ranked.map((row, order) => (
            <RankRow
              key={row.id}
              order={order}
              index={index}
              tint="var(--ios-teal)"
              share={(row.liquidity! / total) * 100}
              value={`$${poolLiquidity(row.liquidity)}`}
              sub={`${feeLabel(row.fee_bp)} fee${row.trustlines === null ? "" : ` · ${row.trustlines.toLocaleString("en-US")} trustlines`}`}
              lead={<PairIcons base={row.reserves[0].asset} counter={row.reserves[1].asset} small />}
              name={
                <Link href={`/liquidity-pools/${row.id}`} prefetch={false} title={`${row.pair} pool ${row.id}`} className="rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ios-blue">
                  {row.pair}
                </Link>
              }
            />
          ))}
        </ol>
      ) : (
        <p className="my-auto text-[12px] leading-[18px] text-tertiary">No pool in this view could be priced.</p>
      )}
    </Widget>
  );
}
