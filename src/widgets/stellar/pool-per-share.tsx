"use client";

import { Calculator20Filled } from "@fluentui/react-icons";
import { AssetIcon } from "@/components/explorer/asset-icon";
import { exactAssetAmount } from "@/lib/asset-detail-model";
import { assetCode } from "@/lib/explorer-discovery";
import { Widget, WidgetHeader } from "@/motion/widget";
import { ExactText } from "./_markets-parts";

/** Stellar · medium. What one LP share is backed by: the amount of each reserve per share, rounded down to seven decimals, beside its asset. */
export function PoolPerShareWidget({ index, reserves, perShare }: { index?: number; reserves: { asset: string }[]; perShare: (string | null)[] }) {
  return (
    <Widget size="medium" index={index} label="Reserves per LP share">
      <WidgetHeader icon={<Calculator20Filled />} tint="var(--ios-teal)" title={<h2 className="inline">Reserves per LP share</h2>} subtitle="For 1 LP share, rounded down to seven decimals" />
      <dl className="my-auto flex flex-col">
        {reserves.map((reserve, i) => (
          <div key={reserve.asset} className="flex h-[42px] min-w-0 items-center gap-2.5 border-split not-first:border-t-[0.5px]">
            <AssetIcon asset={reserve.asset} className="size-6 shrink-0" />
            <dt className="min-w-0 flex-1 truncate text-[13px] font-medium text-secondary">{assetCode(reserve.asset)}</dt>
            <dd className="max-w-[70%] shrink-0 truncate text-[17px] leading-6 font-semibold tracking-tight text-heading tabular">
              <ExactText text={exactAssetAmount(perShare[i])} />
            </dd>
          </div>
        ))}
      </dl>
    </Widget>
  );
}
