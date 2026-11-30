"use client";

import { Savings20Filled } from "@fluentui/react-icons";
import { Button } from "@/components/ui/button";
import { formatUtcDay } from "@/lib/date-format";
import { assetCode } from "@/lib/explorer-discovery";
import type { PoolStatisticsSummary } from "@/lib/pool-statistics";
import { Widget, WidgetHeader } from "@/motion/widget";
import { HERO, META, UNIT } from "./_parts";

export function PoolFeesWidget({ index, data, loading, error, retry }: {
  index: number;
  data?: PoolStatisticsSummary;
  loading: boolean;
  error?: string;
  retry: () => void;
}) {
  return (
    <Widget size="medium" index={index} label="Pool fees and yield">
      <WidgetHeader
        icon={<Savings20Filled />}
        tint="var(--ios-green)"
        title="Fee yield"
        subtitle={data ? `${formatUtcDay(data.from)} – ${formatUtcDay(data.to)} UTC · Orion` : "Completed UTC days · Orion"}
        extra={error && <Button variant="ghost" size="sm" onClick={retry}>Retry</Button>}
      />
      {loading ? (
        <p className={`mt-3 ${META}`} role="status">Loading pool statistics…</p>
      ) : data ? (
        <div className="mt-2 min-w-0">
          {data.annualizedYieldPercent === null ? (
            <p className="text-sm font-medium text-heading">Yield unavailable</p>
          ) : (
            <p className="flex min-w-0 items-baseline gap-1.5" title={`Annualized fee yield · daily USD reference from ${data.pricingSource}`}>
              <span className={`${HERO} truncate tabular`}>{data.annualizedYieldPercent}%</span>
              <span className={`${UNIT} shrink-0`}>annualized · USD</span>
            </p>
          )}
          <p className={META}>
            <span>{data.confirmedDays} of {data.days} days confirmed</span>
            {data.swaps !== null && ` · ${BigInt(data.swaps).toLocaleString("en-US")} swaps`}
          </p>
          {(data.fees || data.volume) && (
            <dl className="mt-1 space-y-0.5 text-[11px] tabular-nums">
              {(data.fees ?? data.volume)?.map(({ asset }, index) => (
                <div className="flex min-w-0 items-baseline gap-2" key={asset}>
                  <dt className="max-w-24 shrink-0 truncate text-secondary" title={asset}>{assetCode(asset)}</dt>
                  {data.fees && <dd className="min-w-0 truncate" title={`${data.fees[index].amount} ${asset} in fees`}>{data.fees[index].amount} fees</dd>}
                  {data.volume && <dd className="min-w-0 truncate text-tertiary" title={`${data.volume[index].amount} ${asset} in volume`}>{data.volume[index].amount} volume</dd>}
                </div>
              ))}
            </dl>
          )}
          {data.unindexed && <p className="text-[11px] leading-[18px] text-tertiary">Pool history is unindexed for this window.</p>}
          {!data.unindexed && !data.reconciled && <p className={META}>Range coverage is incomplete.</p>}
          {error && <p className={META} role="status">Refresh unavailable · last verified window</p>}
        </div>
      ) : (
        <p className={`mt-3 ${META}`} role="status">Pool statistics unavailable.</p>
      )}
    </Widget>
  );
}
