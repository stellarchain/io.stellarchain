"use client";

import { ArrowSwap16Regular, Scales20Filled } from "@fluentui/react-icons";
import { AssetIcon } from "@/components/explorer/asset-icon";
import { PoolHelp } from "@/components/explorer/pool-directory-ui";
import { assetCode } from "@/lib/explorer-discovery";
import { Widget, WidgetHeader } from "@/motion/widget";
import { Figure } from "./_markets-parts";
import { HERO, META, UNIT } from "./_parts";

const SIX = { maximumSignificantDigits: 6 } as const;

/** Stellar · medium. The ratio of the two reported reserves, both ways round, beside the pair it converts between. Before swap fees and price impact. */
export function PoolRatioWidget({ index, reserves, ratio }: { index?: number; reserves: { asset: string }[]; ratio: number | null }) {
  const [a, b] = reserves.map((reserve) => assetCode(reserve.asset));
  const inverse = ratio !== null && ratio > 0 && Number.isFinite(1 / ratio) ? 1 / ratio : null;
  return (
    <Widget size="medium" index={index} label="Reserve ratio">
      <WidgetHeader
        icon={<Scales20Filled />}
        tint="var(--ios-indigo)"
        title={<h2 className="inline">Reserve ratio</h2>}
        subtitle="Before swap fees and price impact"
        extra={<PoolHelp label="About the reserve ratio">Ratio of the reported reserves. Swap fees and price impact affect the amount received in a trade.</PoolHelp>}
      />
      <div className="my-auto flex min-w-0 items-end justify-between gap-3">
        <div className="flex min-w-0 flex-col">
          <span className="text-[11px] leading-[18px] text-tertiary">1 {a} ≈</span>
          <div className="flex min-w-0 items-baseline gap-1.5">
            {ratio === null ? <span className={HERO}>—</span> : <Figure value={ratio} format={SIX} className={`${HERO} truncate`} />}
            <span className={UNIT}>{b}</span>
          </div>
          <p className={`${META} mt-1`}>
            1 {b} ≈ {inverse === null ? "—" : new Intl.NumberFormat("en-US", SIX).format(inverse)} {a}
          </p>
        </div>
        <div aria-hidden="true" className="flex shrink-0 items-center gap-1.5 rounded-full bg-fill-tertiary p-1.5 text-tertiary">
          <AssetIcon asset={reserves[0].asset} className="size-8" />
          <ArrowSwap16Regular />
          <AssetIcon asset={reserves[1].asset} className="size-8" />
        </div>
      </div>
    </Widget>
  );
}
