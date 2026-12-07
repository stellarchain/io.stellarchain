"use client";

import { IS_MAINNET } from "@/lib/orion-origin.mjs";

import { Wallet20Filled } from "@fluentui/react-icons";
import { useState } from "react";
import { InfoLabel } from "@/components/explorer/discovery-ui";
import type { AccountValuation } from "@/hooks/use-account-valuation";
import { accountValuationNote, formatReferenceValue } from "@/lib/account-balances";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { ACCOUNT_HERO_ROW, COMPACT, PLAIN_HERO_ROW, REST, SegmentBar, SERIES, type Segment } from "./_accounts-parts";
import { HERO, META, Placeholder } from "./_parts";

const VALUE_SCALE = 1e18;

/** Stellar · small. The account's estimated USD value, with its priced balances as one bar split by share; hover a part to read the asset. */
export function AccountValueWidget({ index, valuation, count }: { index?: number; valuation: AccountValuation; count: number }) {
  const { model, loading } = valuation;
  // A price read that did not complete, or an old price, is said: never "0 priced" or a total that looks current.
  const note = accountValuationNote({ pricedCount: model.pricedCount, count, error: valuation.error, stale: valuation.stale, cexTimestamp: valuation.cexTimestamp });
  const [focus, setFocus] = useState<string | null>(null);
  const priced = model.rows.filter((row) => row.basisPoints !== null && row.basisPoints > 0);
  const named = priced.slice(0, 4);
  const rest = priced.slice(4).reduce((sum, row) => sum + (row.basisPoints ?? 0), 0);
  const segments: Segment[] = [
    ...named.map((row, i) => ({ key: row.key, label: row.name, value: row.basisPoints ?? 0, color: SERIES[i] })),
    ...(rest > 0 ? [{ key: "rest", label: "Other assets", value: rest, color: REST }] : []),
  ];
  const exact = formatReferenceValue(model.totalUnits);
  const total = Number(model.totalUnits) / VALUE_SCALE;
  const shown = segments.find((segment) => segment.key === focus) ?? segments[0];
  // Only a compacted total rolls; exact cents, the placeholder and the dash are plain text.
  const rolling = model.pricedCount > 0 && total >= 1e6;
  return (
    <Widget size="small" index={index} label="Account value">
      <WidgetHeader
        icon={<Wallet20Filled />}
        tint="var(--ios-blue)"
        title="Value"
        subtitle={note.tone === "stale" && note.asOf ? `As of ${note.asOf}` : "Priced balances"}
        extra={
          <InfoLabel
            label="Account value"
            info="Estimated USD value of priced classic-account balances. XLM uses Orion CEX; issued assets use dated issuer-specific DEX rates into XLM, then XLM/USD. Includes reserved XLM. Unpriced assets, pool-share values and Soroban-only holdings are outside this estimate; this is an estimate, not an executable quote."
          >
            {null}
          </InfoLabel>
        }
      />
      <dl aria-label="Account value" className="flex min-h-0 flex-1 flex-col">
        <dt className="sr-only">Estimated value</dt>
        <dd className={rolling ? ACCOUNT_HERO_ROW : PLAIN_HERO_ROW} title={model.pricedCount ? exact + " USD estimated" : "No reference valuation available"}>
          {model.pricedCount ? (
            <>
              <span className="text-[18px] leading-none font-medium text-tertiary">≈</span>
              {/* Small values keep their exact cents; large ones compact, with the exact figure on the next line. */}
              {total < 1e6 ? <span className={`${HERO} truncate tabular`}>{exact}</span> : <AnimatedNumber value={total} format={COMPACT} className={HERO} />}
            </>
          ) : loading ? (
            <Placeholder className="h-7 w-24" />
          ) : (
            <span className={HERO}>—</span>
          )}
        </dd>
        {total >= 1e6 && model.pricedCount > 0 && <dd className={`${META} @max-[419px]:hidden`}>{exact}</dd>}
        <dd className={META} title={IS_MAINNET ? note.detail : undefined} data-valuation={IS_MAINNET ? note.tone : undefined}>
          {IS_MAINNET ? (
            <>
              {note.mark && <span className="font-semibold text-ios-orange">{note.mark} </span>}
              {note.text}
            </>
          ) : (
            "USD estimates unavailable on this network"
          )}
        </dd>
        <dd className="mt-auto flex flex-col gap-1.5">
          <SegmentBar segments={segments} index={index} focus={focus} onFocus={setFocus} />
          <div className="flex justify-between gap-2 text-[10px] leading-none text-tertiary tabular">
            <span className="truncate">{shown ? shown.label : loading ? "Pricing balances…" : note.tone === "failed" ? "Prices not loaded" : "No priced balance"}</span>
            <span>{shown ? `${(shown.value / 100).toFixed(shown.value % 100 ? 1 : 0)}%` : "—"}</span>
          </div>
        </dd>
      </dl>
    </Widget>
  );
}
