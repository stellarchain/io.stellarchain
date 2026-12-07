"use client";

import { Star20Filled } from "@fluentui/react-icons";
import Link from "next/link";
import { useState } from "react";
import { InfoLabel } from "@/components/explorer/discovery-ui";
import { formatRichBalance } from "@/lib/rich-list";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { COMPACT, Donut, LegendRow, REST, type Segment } from "./_accounts-parts";
import { HERO, META, Placeholder, UNIT } from "./_parts";

const PERCENT = { style: "percent", minimumFractionDigits: 2, maximumFractionDigits: 2 } as const;

/** Stellar · large. Total XLM supply with holder concentration as a donut: the top 10, the next 40, the next 50 and everyone else. Hover a slice or a row to isolate it. */
export function RichlistSupplyWidget({
  index,
  supplyUnits,
  loading,
  concentration,
  price,
  priceStale = false,
  burn,
}: {
  index?: number;
  /** Total XLM in stroop units, burn account excluded. */
  supplyUnits: bigint | null | undefined;
  loading: boolean;
  /** Cumulative share of supply, in percent, held by the top `count` accounts. */
  concentration?: (count: number) => number | null;
  price: number | null;
  /** The XLM/USD quote behind `price` is stale; the estimate says so in text. */
  priceStale?: boolean;
  burn?: { href: string; units: bigint };
}) {
  const [focus, setFocus] = useState<string | null>(null);
  const top10 = concentration?.(10) ?? null,
    top50 = concentration?.(50) ?? null,
    top100 = concentration?.(100) ?? null;
  const known = top10 !== null && top50 !== null && top100 !== null;
  const segments: Segment[] = known
    ? [
        { key: "10", label: "Top 10 accounts", value: top10, color: "var(--ios-yellow)" },
        { key: "50", label: "Ranked 11 to 50", value: top50 - top10, color: "var(--ios-orange)" },
        { key: "100", label: "Ranked 51 to 100", value: top100 - top50, color: "var(--ios-blue)" },
        { key: "rest", label: "Everyone else", value: 100 - top100, color: REST },
      ]
    : [];
  const supply = supplyUnits ? Number(supplyUnits) / 1e7 : null;
  return (
    <Widget size="large" index={index} label="XLM supply">
      <WidgetHeader
        icon={<Star20Filled />}
        tint="var(--ios-yellow)"
        title="XLM supply"
        subtitle="Burn account excluded"
        extra={
          <InfoLabel label="XLM supply" info="Ledger total coins minus the known Stellar burn account. This includes Foundation holdings and reserves; it is not circulating supply.">
            {null}
          </InfoLabel>
        }
      />
      <div className="mt-3 flex items-baseline gap-1.5" title={supplyUnits ? formatRichBalance(supplyUnits) + " XLM" : undefined}>
        {supply !== null ? <AnimatedNumber value={supply} format={COMPACT} className="text-[34px] leading-none font-semibold tracking-tight text-heading" /> : loading ? <Placeholder className="h-[34px] w-32" /> : <span className={HERO}>—</span>}
        <span className={UNIT}>XLM</span>
      </div>
      <p className={META}>
        {supply !== null && price !== null
          ? `≈ $${(supply * price).toLocaleString("en-US", { notation: "compact", maximumFractionDigits: 2 })} at $${price.toFixed(4)} per XLM${priceStale ? " · stale reference" : ""}`
          : supply !== null
            ? "USD reference unavailable"
            : loading
              ? "Loading the ledger total…"
              : "Supply unavailable"}
      </p>
      <div className="mt-2 flex min-h-0 flex-1 items-center gap-4">
        <Donut segments={segments} size={148} stroke={16} index={index} focus={focus} onFocus={setFocus}>
          <div className="leading-none">
            <div className="text-[11px] text-tertiary">Top 100 hold</div>
            <div className="mt-1 text-[22px] font-semibold tracking-tight text-heading">{top100 !== null ? <AnimatedNumber value={top100 / 100} format={{ style: "percent", maximumFractionDigits: 1 }} /> : "—"}</div>
          </div>
        </Donut>
        <ul className="min-w-0 flex-1" aria-label="Share of total XLM supply">
          {known ? (
            segments.map((segment, i) => (
              <LegendRow
                key={segment.key}
                first={i === 0}
                color={segment.color}
                label={segment.label}
                value={<AnimatedNumber value={segment.value / 100} format={PERCENT} />}
                dim={!!focus && focus !== segment.key}
                onFocus={(on) => setFocus(on ? segment.key : null)}
              />
            ))
          ) : (
            <li className="text-[12px] leading-relaxed text-tertiary">{loading ? "Loading the ranking…" : "Concentration needs 100 ranked accounts and a valid supply."}</li>
          )}
        </ul>
      </div>
      {burn && (
        <Link href={burn.href} className="mt-2 inline-flex min-h-6 w-fit items-center rounded-sm text-[11px] text-tertiary outline-none hover:text-heading hover:underline focus-visible:ring-2 focus-visible:ring-ios-blue" title={formatRichBalance(burn.units) + " XLM held in the known burn account."}>
          {formatRichBalance(burn.units)} XLM in the burn account
        </Link>
      )}
    </Widget>
  );
}
