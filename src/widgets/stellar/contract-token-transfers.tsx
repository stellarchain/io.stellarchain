"use client";

import { useState } from "react";
import { ArrowSwap20Filled } from "@fluentui/react-icons";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAssetTransferHistory } from "@/hooks/use-asset-transfer-history";
import { ASSET_TRANSFER_DAYS } from "@/lib/asset-aggregates";
import { exactAssetAmount } from "@/lib/asset-detail-model";
import { tokenAssetHref, type VerifiedContractAsset } from "@/lib/contract-token";
import { Widget, WidgetHeader } from "@/motion/widget";
import { AssetAggregatePicker } from "./asset-aggregate-picker";
import { HERO, META, OpenLink, Placeholder, UNIT } from "./_parts";

export function ContractTokenTransfersWidget({ asset, index }: { asset: VerifiedContractAsset | null; index?: number }) {
  const { read, path, window } = useAssetTransferHistory(asset?.id ?? null);
  const [selected, setSelected] = useState<number | null>(null);
  const days = read.data?.records ?? [];
  const covered = days.filter(day => day.state === "covered").length;
  const latestCovered = days.findLastIndex(day => day.state === "covered");
  const selection = selected ?? (latestCovered >= 0 ? latestCovered : days.length - 1);
  const day = days[selection];
  const date = day ? day.start.slice(0, 10) + " UTC" : "";
  const measured = day?.state === "covered";
  const breakdown = day?.kindCounts;
  const observations = measured
    ? `${exactAssetAmount(breakdown?.sac_transfer)} SAC transfers · ${exactAssetAmount(breakdown?.mint)} mints · ${exactAssetAmount(breakdown?.burn)} burns`
    : day?.state === "provisional" ? "provisional observation" : "coverage unavailable";
  const summary = `${date} · ${observations}`;
  const subtitle = asset
    ? `${asset.code} asset index · ${read.data ? `${covered}/${ASSET_TRANSFER_DAYS} UTC days${read.data.complete ? "" : " · partial"}${read.stale ? " · last verified" : ""}` : "completed UTC days"}`
    : "Transfer coverage unavailable";
  return (
    <Widget size="medium" index={index} label="Token transfers">
      <WidgetHeader icon={<ArrowSwap20Filled />} tint="var(--ios-green)" title="Token transfers" subtitle={subtitle}
        extra={asset && <span className="flex shrink-0 items-center gap-2">
          <Button variant="ghost" size="icon-sm" aria-label="Refresh token transfers"
            disabled={!path || read.refreshing} onClick={read.retry}><RefreshCw /></Button>
          <OpenLink href={tokenAssetHref(asset) + "/transfers"} label="Open asset transfers" />
        </span>} />
      {asset && (read.loading || !window) ? <Placeholder className="mt-4 h-12 w-full" /> : day ? (
        <>
          <div className="mt-1 flex min-w-0 items-baseline gap-1.5">
            <span className={`${HERO} truncate tabular`}>{measured ? exactAssetAmount(day.transfers) : "—"}</span>
            <span className={UNIT}>indexed movements</span>
          </div>
          <p className="mb-1 line-clamp-2 break-words text-[11px] leading-4 text-tertiary tabular" title={summary}>{summary}</p>
          <AssetAggregatePicker label="Token transfer day"
            values={days.map(row => row.state === "covered" ? Number(row.transfers) : null)}
            selection={selection} description={summary} onSelect={setSelected} barClassName="bg-ios-green" />
        </>
      ) : (
        <p className={`${META} mt-3`}>Indexed daily token movements are unavailable.</p>
      )}
    </Widget>
  );
}
