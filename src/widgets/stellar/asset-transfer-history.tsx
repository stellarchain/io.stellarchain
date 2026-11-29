"use client";

import { useCallback, useState } from "react";
import { DataBarVertical20Filled } from "@fluentui/react-icons";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useStellar } from "@/components/explorer/stellar-provider";
import { cachedRead, useExplorerQuery } from "@/hooks/use-explorer-query";
import {
  ASSET_TRANSFER_DAYS,
  assetTransferHistoryPath,
  assetTransferHistoryWindow,
  parseAssetTransferHistory,
  type AssetTransferHistory,
} from "@/lib/asset-aggregates";
import { exactAssetAmount } from "@/lib/asset-detail-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { AssetAggregatePicker } from "./asset-aggregate-picker";
import { HERO, META, Placeholder } from "./_parts";

function describeDay(day: AssetTransferHistory["records"][number], code: string) {
  const date = `${day.start.slice(0, 10)} UTC`;
  if (day.state === "uncovered") return `${date} · coverage unavailable`;
  if (day.state === "provisional") return `${date} · provisional observation`;
  const amount = day.amount !== null ? `${exactAssetAmount(day.amount)} ${code}` : "amount unavailable";
  const senders = day.senders === null ? "senders unavailable" : `${exactAssetAmount(day.senders)} senders`;
  const recipients = day.recipients === null ? "recipients unavailable" : `${exactAssetAmount(day.recipients)} recipients`;
  return `${date} · ${exactAssetAmount(day.transfers)} transfers · ${amount} · ${senders} · ${recipients}`;
}

export function AssetTransferHistoryWidget({ index, id, code }: { index?: number; id: string; code: string }) {
  const { now } = useStellar();
  const window = assetTransferHistoryWindow(now);
  const path = window && assetTransferHistoryPath(id, window);
  const from = window?.from, end = window?.end;
  const load = useCallback(async (fresh: boolean) => {
    if (!path || !from || !end) throw Error("The completed UTC window is unavailable.");
    return parseAssetTransferHistory(await cachedRead<unknown>(path, fresh), id, { from, end });
  }, [path, id, from, end]);
  const read = useExplorerQuery(path, load, { refreshInterval: 0 });
  const [selected, setSelected] = useState<number | null>(null);
  const days = read.data?.records ?? [];
  const covered = days.filter(row => row.state === "covered").length;
  const latestCovered = days.findLastIndex(row => row.state === "covered");
  const selection = selected ?? (latestCovered >= 0 ? latestCovered : days.length - 1);
  const day = days[selection];
  const pending = read.loading || !window;
  const description = day ? describeDay(day, code) : "";
  const legend = read.data
    ? `${covered} of ${ASSET_TRANSFER_DAYS} UTC days covered · ${read.data.coverage.complete ? "Orion" : "partial Orion coverage"}${read.stale ? " · last verified" : ""}`
    : `Last ${ASSET_TRANSFER_DAYS} completed UTC days`;
  return (
    <Widget size="medium" index={index} label={`${code} daily transfer activity`}>
      <WidgetHeader
        icon={<DataBarVertical20Filled />}
        tint="var(--ios-orange)"
        title={<h2>Transfers per day</h2>}
        subtitle={legend}
        extra={<Button variant="ghost" size="icon-sm" aria-label="Refresh transfer history" disabled={!path || read.refreshing} onClick={read.retry}><RefreshCw /></Button>}
      />
      {pending ? <Placeholder className="mt-4 h-12 w-full" /> : day ? (
        <>
          <p className={`${HERO} mt-1 truncate tabular`}>{day.state === "covered" ? exactAssetAmount(day.transfers) : "—"}</p>
          <p className="mb-1 line-clamp-2 break-words text-[11px] leading-4 text-tertiary tabular" title={description}>{description}</p>
          <AssetAggregatePicker label="Transfer day" values={days.map(row => row.state === "covered" ? Number(row.transfers) : null)}
            selection={selection} description={description} onSelect={setSelected} barClassName="bg-ios-orange" />
        </>
      ) : (
        <p className={`${META} mt-3`}>Daily transfer history is unavailable.</p>
      )}
    </Widget>
  );
}
