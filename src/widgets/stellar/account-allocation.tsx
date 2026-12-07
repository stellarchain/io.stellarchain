"use client";

import { DataPie20Filled } from "@fluentui/react-icons";
import Link from "next/link";
import { useState } from "react";
import type { AccountValuation } from "@/hooks/use-account-valuation";
import { accountValuationNote } from "@/lib/account-balances";
import { Widget, WidgetHeader } from "@/motion/widget";
import { COMPACT, LegendRow, REST, SegmentBar, SERIES, type Segment } from "./_accounts-parts";
import { OpenLink } from "./_parts";

const LEADERS = 3;
const share = (basisPoints: number) => `${(basisPoints / 100).toFixed(basisPoints % 100 ? 2 : 0)}%`;
const usd = (units: bigint | null) => (units === null ? null : "≈ $" + (Number(units) / 1e18).toLocaleString("en-US", COMPACT));

/** Stellar · medium. The account's priced balances by estimated USD value: one split bar with its three leaders as rows. Hover a part or a row to isolate it. */
export function AccountAllocationWidget({ index, valuation, count, href, className }: { index?: number; valuation: AccountValuation; count: number; href?: string; className?: string }) {
  const { model, loading } = valuation;
  const [focus, setFocus] = useState<string | null>(null);
  const priced = model.rows.filter((row) => row.basisPoints !== null && row.basisPoints > 0);
  const rest = priced.slice(LEADERS).reduce((sum, row) => sum + (row.basisPoints ?? 0), 0);
  const segments: (Segment & { href?: string; worth?: string | null })[] = [
    ...priced.slice(0, LEADERS).map((row, i) => ({ key: row.key, label: row.name, value: row.basisPoints ?? 0, color: SERIES[i % SERIES.length], href: row.href, worth: usd(row.valueUnits) })),
    ...(rest > 0 ? [{ key: "rest", label: `${priced.length - LEADERS} more`, value: rest, color: REST }] : []),
  ];
  const unpriced = count - model.pricedCount;
  const note = accountValuationNote({ pricedCount: model.pricedCount, count, error: valuation.error, stale: valuation.stale, cexTimestamp: valuation.cexTimestamp });
  // One line, so the caveat that matters most leads: an incomplete read, then an old price, then plain coverage.
  const basis = note.tone === "failed" ? "Prices unavailable"
    : note.tone === "partial" ? `Price read incomplete · ${unpriced} unpriced`
      : note.tone === "stale" ? `Stale prices${note.asOf ? ` · as of ${note.asOf}` : ""}`
        : unpriced > 0 ? `By estimated value · ${unpriced} unpriced` : "By estimated USD value";
  return (
    <Widget size="medium" index={index} label="Allocation" className={className}>
      <WidgetHeader
        icon={<DataPie20Filled />}
        tint="var(--ios-indigo)"
        title="Allocation"
        subtitle={basis}
        extra={href && <OpenLink href={href} label="Open balances" />}
      />
      <SegmentBar segments={segments} index={index} focus={focus} onFocus={setFocus} className="mt-3 h-3" />
      <div className="mt-auto">
        {segments.length ? (
          <ul className="min-w-0" aria-label="Balances by estimated value">
            {segments.map((segment, i) => (
              <LegendRow
                key={segment.key}
                first={i === 0}
                color={segment.color}
                label={
                  segment.href ? (
                    <Link href={segment.href} prefetch={false} className="rounded-sm outline-none hover:text-heading hover:underline focus-visible:ring-2 focus-visible:ring-ios-blue">
                      {segment.label}
                    </Link>
                  ) : (
                    segment.label
                  )
                }
                value={
                  <>
                    {segment.worth && <span className="mr-3 font-normal text-tertiary">{segment.worth}</span>}
                    {share(segment.value)}
                  </>
                }
                dim={!!focus && focus !== segment.key}
                onFocus={(on) => setFocus(on ? segment.key : null)}
              />
            ))}
          </ul>
        ) : (
          <p className="text-[12px] leading-relaxed text-tertiary">
            {loading ? "Pricing balances…" : note.tone === "failed" ? "Reference prices could not be loaded, so shares are unavailable." : "No balance has a reference price, so shares are unavailable."}
          </p>
        )}
      </div>
    </Widget>
  );
}
