"use client";

import { Beaker20Filled } from "@fluentui/react-icons";
import Link from "next/link";
import { Address } from "@/components/explorer/address";
import { AssetIcon } from "@/components/explorer/asset-icon";
import { assetHref, poolLiquidity } from "@/components/explorer/pool-directory-ui";
import { exactAssetAmount } from "@/lib/asset-detail-model";
import { assetCode } from "@/lib/explorer-discovery";
import { Widget, WidgetHeader } from "@/motion/widget";
import { SplitBar } from "./_markets-parts";

const TINTS = ["var(--ios-blue)", "var(--ios-teal)"];

/**
 * Stellar · large. The pool's two reserves: each asset as a tile with its exact
 * reported balance and its USD reference value, over a split bar of how the
 * estimated value divides between them.
 */
export function PoolReservesWidget({ index, reserves, values, shares }: { index?: number; reserves: { asset: string; amount: string }[]; values: (number | null)[]; shares: (number | null)[] }) {
  const split = shares.every((share) => share !== null);
  return (
    <Widget size="large" index={index} label="Pool reserves">
      <WidgetHeader icon={<Beaker20Filled />} tint="var(--ios-blue)" title={<h2 className="inline">Pool reserves</h2>} subtitle="Exact balances reported for each asset" />
      <ul className="mt-3 flex min-h-0 flex-1 flex-col gap-2">
        {reserves.map((reserve, i) => (
          <li key={reserve.asset} className="flex min-h-0 min-w-0 flex-1 flex-col justify-center gap-1 rounded-[14px] bg-fill-quaternary px-3 py-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <AssetIcon asset={reserve.asset} className="size-8 shrink-0" />
              <div className="flex min-w-0 flex-1 flex-col">
                <Link href={assetHref(reserve.asset)} prefetch={false} title={reserve.asset} className="inline-block min-h-6 w-fit max-w-full truncate rounded-sm text-[13px] leading-6 font-semibold text-heading outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ios-blue">
                  {assetCode(reserve.asset)}
                </Link>
                {reserve.asset === "native" ? (
                  <span className="truncate text-[11px] leading-4 text-tertiary">Stellar native asset</span>
                ) : (
                  <span className="inline-flex min-w-0 items-center gap-1 text-[11px] leading-4 text-tertiary">
                    Issuer <Address id={reserve.asset.split(":")[1]} />
                  </span>
                )}
              </div>
              {split && <span className="shrink-0 text-[12px] font-medium text-secondary tabular">{shares[i]!.toFixed(2)}%</span>}
            </div>
            <p className="truncate text-[17px] leading-6 font-semibold tracking-tight text-heading tabular" title={`${exactAssetAmount(reserve.amount)} ${assetCode(reserve.asset)}`}>
              {exactAssetAmount(reserve.amount)}
            </p>
            <p className="truncate text-[11px] leading-4 text-tertiary tabular">≈ {poolLiquidity(values[i])} USD reference value</p>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-col gap-1.5">
        <SplitBar index={index} className="h-2.5" parts={split ? reserves.map((reserve, i) => ({ key: reserve.asset, label: assetCode(reserve.asset), value: shares[i]!, color: TINTS[i] })) : []} />
        <p className="truncate text-[10px] leading-none text-tertiary">{split ? "Share of estimated value · both assets quoted in USD" : "Value split unavailable: a reserve has no quote"}</p>
      </div>
    </Widget>
  );
}
