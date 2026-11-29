"use client";

import { useCallback, useState } from "react";
import { DataHistogram20Filled } from "@fluentui/react-icons";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cachedRead, useExplorerQuery } from "@/hooks/use-explorer-query";
import { holderDistributionPath, parseAssetHolderDistribution } from "@/lib/asset-aggregates";
import { exactAssetAmount } from "@/lib/asset-detail-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { AssetAggregatePicker } from "./asset-aggregate-picker";
import { META, Placeholder } from "./_parts";

export function AssetHolderDistributionWidget({ index, id, code }: { index?: number; id: string; code: string }) {
  const path = holderDistributionPath(id);
  const load = useCallback((fresh: boolean) =>
    cachedRead(path!, fresh, value => parseAssetHolderDistribution(value, id)), [id, path]);
  const read = useExplorerQuery(path, load, { refreshInterval: 0 });
  const [selected, setSelected] = useState(0);
  const data = read.data;
  const buckets = data?.buckets ?? [];
  const selection = Math.min(selected, Math.max(buckets.length - 1, 0));
  const bucket = buckets[selection];
  const top = data?.complete && data.top.find(row => row.top_n === "1" && row.measured_holders === "1" && row.complete);
  const count = bucket ? exactAssetAmount(bucket.holders) : "";
  const includesZero = bucket && BigInt(bucket.min_atomic) === BigInt(0);
  const zeroBalance = bucket?.max_atomic != null && BigInt(bucket.max_atomic) === BigInt(0);
  const nouns = zeroBalance ? ["zero-balance entry", "zero-balance entries"]
    : includesZero ? ["entry", "entries"] : ["holder", "holders"];
  const readout = bucket
    ? `${bucket.label} ${code} per ${includesZero ? "entry" : "holder"} · ${count} ${nouns[count === "1" ? 0 : 1]} · ${exactAssetAmount(bucket.amount)} ${code} held`
    : "";
  const legend = data
    ? `${data.complete ? "Orion" : "Partial Orion coverage"} · Ledger #${exactAssetAmount(data.as_of_ledger)}${read.stale ? " · last verified" : ""}`
    : "Orion snapshot";
  return (
    <Widget size="medium" index={index} label={`${code} holder distribution`}>
      <WidgetHeader
        icon={<DataHistogram20Filled />}
        tint="var(--ios-teal)"
        title={<h2>Holders by balance size</h2>}
        subtitle={legend}
        extra={<Button variant="ghost" size="icon-sm" aria-label="Refresh holder distribution" disabled={read.refreshing} onClick={read.retry}><RefreshCw /></Button>}
      />
      {read.loading ? <Placeholder className="mt-4 h-12 w-full" /> : bucket ? (
        <>
          {top && top.pct_of_positive_balances !== null && (
            <p className="mt-2 text-xs font-semibold text-heading tabular">Largest holder · {top.pct_of_positive_balances}% of positive balances</p>
          )}
          <p className="mt-1 line-clamp-2 break-words text-[11px] leading-4 text-tertiary tabular" title={readout}>{readout}</p>
          <AssetAggregatePicker label="Holder balance range" values={buckets.map(row => Number(row.holders))}
            selection={selection} description={readout} onSelect={setSelected} barClassName="bg-ios-teal" />
        </>
      ) : (
        <p className={`${META} mt-3`}>{data?.complete
          ? "No balances in this snapshot."
          : data ? "Holder distribution coverage is incomplete." : read.error ?? "Holder distribution is unavailable."}</p>
      )}
    </Widget>
  );
}
