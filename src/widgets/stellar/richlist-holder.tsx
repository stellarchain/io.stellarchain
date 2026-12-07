"use client";

import { AccountIdenticon } from "@/components/explorer/account-identicon";
import { formatRichBalance, formatRichShare } from "@/lib/rich-list";
import { shorten } from "@/lib/stellar-model";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { COMPACT } from "./_accounts-parts";
import { fraction, HERO, META, OpenLink, Placeholder, Track, UNIT } from "./_parts";

// Gold, silver, bronze: the chip carries the rank.
const MEDAL = ["var(--ios-yellow)", "oklch(0.6 0.012 260)", "var(--ios-orange)"];

/** Stellar · small. One of the three largest XLM holders: balance with rolling digits, share of supply, and a bar scaled against the largest holder. */
export function RichlistHolderWidget({
  index,
  rank,
  holder,
  topUnits,
  label,
  loading,
}: {
  index?: number;
  rank: 1 | 2 | 3;
  holder?: { account_id: string; balanceUnits: bigint; share: number | null };
  /** The largest holder's balance, to scale the bar. */
  topUnits?: bigint;
  /** A personal or directory label, when the address has one. */
  label?: string;
  loading: boolean;
}) {
  const tint = MEDAL[rank - 1];
  const relative = holder && topUnits && topUnits > BigInt(0) ? Number((holder.balanceUnits * BigInt(10000)) / topUnits) / 100 : null;
  return (
    <Widget size="small" index={index} label={`Largest holder, rank ${rank}`}>
      <WidgetHeader
        icon={<span className="text-[13px] leading-none font-bold tabular">{rank}</span>}
        tint={tint}
        title={holder ? (label ?? shorten(holder.account_id, 4)) : `Rank ${rank}`}
        subtitle={holder ? (label ? shorten(holder.account_id, 4) : "Unlabelled account") : "By XLM balance"}
        extra={holder && <OpenLink href={"/accounts/" + holder.account_id} label={`Open the account ranked ${rank}`} />}
      />
      <div className="mt-2.5 flex items-center gap-2" title={holder ? formatRichBalance(holder.balanceUnits) + " XLM" : undefined}>
        <div className="flex min-w-0 flex-1 items-baseline gap-1">
          {holder ? <AnimatedNumber value={Number(holder.balanceUnits) / 1e7} format={COMPACT} className={HERO} /> : loading ? <Placeholder className="h-7 w-20" /> : <span className={HERO}>—</span>}
          <span className={UNIT}>XLM</span>
        </div>
        {holder && <AccountIdenticon id={holder.account_id} size="sm" />}
      </div>
      <p className={META}>{holder ? (holder.share === null ? "Supply share unavailable" : `${formatRichShare(holder.share)} of supply`) : loading ? "Loading the ranking…" : "Ranking unavailable"}</p>
      <div className="mt-auto flex flex-col gap-1.5">
        <Track share={fraction(relative)} tint={tint} index={index} />
        <div className="flex justify-between text-[10px] leading-none text-tertiary tabular">
          <span>vs rank 1</span>
          <span>{relative === null ? "—" : `${relative.toFixed(relative >= 99.95 ? 0 : 1)}%`}</span>
        </div>
      </div>
    </Widget>
  );
}
