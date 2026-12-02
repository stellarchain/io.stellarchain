"use client";

import { useCallback, useMemo } from "react";
import { PeopleTeam20Filled } from "@fluentui/react-icons";
import { RefreshCw } from "lucide-react";
import { Address } from "@/components/explorer/address";
import { Button } from "@/components/ui/button";
import { cachedRead, useExplorerQuery } from "@/hooks/use-explorer-query";
import { exactAssetAmount } from "@/lib/asset-detail-model";
import { assetHoldersModel, assetHoldersPath, parseAssetHolders } from "@/lib/asset-holders";
import { tokenAssetHref, type VerifiedContractAsset } from "@/lib/contract-token";
import { Widget, WidgetHeader } from "@/motion/widget";
import { HERO, META, OpenLink, Placeholder, UNIT } from "./_parts";

export function ContractTokenHoldersWidget({ asset, index }: { asset: VerifiedContractAsset | null; index?: number }) {
  const id = asset?.id;
  const path = id ? assetHoldersPath(id) : null;
  const load = useCallback((fresh: boolean) => {
    if (!path || !id) return Promise.reject(Error("The underlying asset holder index is unavailable."));
    return cachedRead(path, fresh, value => parseAssetHolders(value, id, { path, requireAssetIdentity: true }));
  }, [path, id]);
  const read = useExplorerQuery(path, load);
  const holders = useMemo(() => read.data ? assetHoldersModel(read.data) : null, [read.data]);
  const rows = holders?.rows.slice(0, 4) ?? [];
  const subtitle = path
    ? `${asset?.code} · Orion ranked sample${read.stale ? " · last verified" : ""}`
    : "Holder coverage unavailable";
  return (
    <Widget size="large" index={index} label="Token holders">
      <WidgetHeader icon={<PeopleTeam20Filled />} tint="var(--ios-blue)" title="Token holders" subtitle={subtitle}
        extra={asset && <span className="flex shrink-0 items-center gap-2">
          {path && <Button variant="ghost" size="icon-sm" aria-label="Refresh token holders"
            disabled={read.refreshing} onClick={read.retry}><RefreshCw /></Button>}
          <OpenLink href={path ? tokenAssetHref(asset) + "/holders" : "/accounts"} label={path ? "Open asset holder balances" : "Open XLM balance ranking"} />
        </span>} />
      {path && read.loading ? <Placeholder className="mt-4 h-20 w-full" /> : !holders ? (
        <p className={`${META} mt-3`}>
          {asset?.issuer === null ? "Explore native balances in the XLM ranking." : "Indexed holder balances are unavailable."}
        </p>
      ) : rows.length ? (
        <>
          <div className="mt-2.5 flex min-w-0 items-baseline gap-1.5">
            <span className={HERO}>{holders.rows.length}</span>
            <span className={UNIT}>{holders.rows.length === 1 ? "loaded address" : "loaded addresses"}</span>
          </div>
          <ol className="mt-2 flex min-h-0 flex-1 flex-col divide-y divide-split">
            {rows.map(row => (
              <li key={row.address} className="flex min-h-6 max-h-10 flex-1 items-center justify-between gap-2">
                <Address id={row.address} />
                <span className="min-w-0 truncate text-right text-xs font-semibold text-heading tabular"
                  title={row.balance === null ? "Balance unavailable" : `${exactAssetAmount(row.balance)} ${asset?.code}`}>
                  {exactAssetAmount(row.balance)}
                </span>
              </li>
            ))}
          </ol>
          <p className={`${META} mt-auto`}>First page of the underlying asset index</p>
        </>
      ) : (
        <p className={`${META} mt-3`}>The ranked sample returned no addresses.</p>
      )}
    </Widget>
  );
}
