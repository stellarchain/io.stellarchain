"use client";

import { Money20Filled } from "@fluentui/react-icons";
import Link from "next/link";
import { AssetIcon } from "@/components/explorer/asset-icon";
import { exactAssetAmount } from "@/lib/asset-detail-model";
import { assetCode } from "@/lib/explorer-discovery";
import { shorten } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { HERO, META, StatusPill, type Tone } from "./_parts";

/** Stellar · medium. What a claimable balance holds: the exact amount beside its asset, with whether a recipient can claim it now. */
export function ClaimAmountWidget({ index, amount, asset, status }: { index?: number; amount: string; asset: string; status: { label: string; tone: Tone } }) {
  const exact = exactAssetAmount(amount),
    code = assetCode(asset),
    native = asset === "native";
  return (
    <Widget size="medium" index={index} label="Claimable amount">
      <WidgetHeader icon={<Money20Filled />} tint="var(--ios-green)" title="Amount" subtitle="Held for its claimants" extra={<StatusPill tone={status.tone}>{status.label}</StatusPill>} />
      <div className="my-auto flex min-w-0 items-center gap-3">
        <AssetIcon asset={asset} className="size-11 shrink-0" />
        <div className="flex min-w-0 flex-col gap-1">
          {/* Every digit is shown: a long amount steps down a size instead of losing its end. */}
          <p title={`${amount} ${code}`} className={cn(HERO, "leading-8 [overflow-wrap:anywhere] tabular", exact.length > 20 ? "text-[17px] leading-6" : exact.length > 14 ? "text-[22px] leading-7" : "")}>
            {exact}
          </p>
          <p className={cn(META, "flex min-w-0 items-center gap-1.5")}>
            <Link
              href={native ? "/assets/XLM" : "/assets/" + encodeURIComponent(asset)}
              prefetch={false}
              className="inline-flex min-h-6 items-center rounded-sm font-semibold text-ios-blue outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ios-blue"
            >
              {code}
            </Link>
            <span className="truncate" title={native ? undefined : asset}>
              {native ? "Stellar native asset" : `issued by ${shorten(asset.split(":")[1] ?? "", 4)}`}
            </span>
          </p>
        </div>
      </div>
    </Widget>
  );
}
