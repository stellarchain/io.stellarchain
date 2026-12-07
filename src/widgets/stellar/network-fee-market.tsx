"use client";

import { Money20Filled } from "@fluentui/react-icons";
import { useMemo } from "react";
import { useStellar } from "@/components/explorer/stellar-provider";
import { feePressure, feeShare, feeStatsAsOf, groupDigits, readFeeMarket, type FeeLevel, type FeePressureLevel } from "@/lib/fee-market";
import { stroopsToXlm } from "@/lib/stellar-model";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { HERO, META, Placeholder, StatusPill, type Tone, Track, UNIT } from "./_parts";

const ROWS: readonly FeeLevel[] = ["p10", "p30", "p50", "p70", "p90", "p95", "p99"];
const STATE: Record<FeePressureLevel, { label: string; tone: Tone }> = {
  calm: { label: "Calm", tone: "green" },
  busy: { label: "Filling", tone: "yellow" },
  elevated: { label: "Above base fee", tone: "yellow" },
  full: { label: "Ledgers full", tone: "red" },
};
const bigger = (a: string, b: string) => (BigInt(a) >= BigInt(b) ? a : b);
const smaller = (a: string, b: string) => (BigInt(a) <= BigInt(b) ? a : b);

/**
 * Stellar · large. The fee market in recent ledgers: the median fee charged
 * per operation as the figure, how contested inclusion is, then the charged
 * and offered fees side by side at seven percentiles, exact in stroops, with
 * bars on a log scale that fill once. A reading that a refresh failed to
 * replace is kept, and the line under the figure leads with the time it was read.
 */
export function NetworkFeeMarketWidget({ index }: { index?: number }) {
  const { fees, feesAt, feesFailed, now, ledgers, error } = useStellar();
  const asOf = feeStatsAsOf({ readAt: feesAt, failed: feesFailed, now });
  const market = useMemo(() => readFeeMarket(fees), [fees]);
  const pressure = feePressure(market);
  const { charged, bid, baseFee, lastLedger } = market;
  const loading = !fees && !ledgers.length && !error;
  const shown = [charged, bid].flatMap((ladder) => (ladder ? ROWS.map((level) => ladder[level]) : []));
  const low = shown.reduce(smaller, shown[0] ?? "1"),
    high = shown.reduce(bigger, shown[0] ?? "1");
  const median = charged?.p50 ?? null;
  const facts = median === null ? null : `${stroopsToXlm(median)} XLM${baseFee ? ` · base fee ${groupDigits(baseFee)}` : ""}`;
  const state = pressure ? STATE[pressure.level] : null;
  return (
    <Widget size="large" index={index} label="Fee market">
      <WidgetHeader
        icon={<Money20Filled />}
        tint="var(--ios-pink)"
        title="Fee market"
        subtitle="Per operation · recent ledgers"
        extra={state ? <StatusPill tone={state.tone}>{state.label}</StatusPill> : undefined}
      />
      <div className="mt-2.5 flex items-baseline gap-1">
        {loading ? (
          <Placeholder className="h-7 w-24" />
        ) : median === null ? (
          <span className={HERO}>—</span>
        ) : Number.isSafeInteger(Number(median)) ? (
          <AnimatedNumber value={Number(median)} className={HERO} />
        ) : (
          <span className={`${HERO} tabular`}>{groupDigits(median)}</span>
        )}
        <span className={UNIT}>stroops median charged</span>
      </div>
      <p className={META} title={asOf?.detail}>
        {asOf ? (
          // The time leads, so that a narrow line cuts the fee facts and never the time.
          [`As of ${asOf.time}`, facts].filter(Boolean).join(" · ")
        ) : facts === null ? (
          loading ? (
            "Reading fee statistics"
          ) : (
            "Fee statistics unavailable"
          )
        ) : (
          <>
            {facts}
            {/* On the narrowest phones the line keeps the fee facts and drops the ledger. */}
            {lastLedger && <span className="@max-[319px]:hidden"> · through ledger {groupDigits(lastLedger)}</span>}
          </>
        )}
      </p>
      {pressure && <p className="mt-1.5 line-clamp-2 text-[11px] leading-4 text-secondary @max-[319px]:line-clamp-3">{pressure.detail}</p>}
      <div className="mt-2 min-h-0 flex-1">
        {charged || bid ? (
          <table className="h-full w-full table-fixed border-collapse text-[11px] leading-none tabular [&_tbody_tr]:border-t-[0.5px] [&_tbody_tr]:border-split">
            <caption className="sr-only">Fee per operation by percentile, in stroops: what was charged and what was offered</caption>
            <colgroup>
              <col className="w-7" />
              <col />
              <col className="w-[4.5rem]" />
              <col className="w-[5.25rem]" />
            </colgroup>
            <thead>
              <tr className="text-[10px] text-tertiary">
                <th scope="col" className="pb-1.5 text-left font-medium">
                  <span className="sr-only">Percentile</span>
                </th>
                <th aria-hidden className="pb-1.5 text-left font-medium" />
                <th scope="col" className="pb-1.5 text-right font-medium">
                  <span aria-hidden className="mr-1 inline-block size-1.5 rounded-full bg-ios-pink align-middle" />
                  Charged
                </th>
                <th scope="col" className="pb-1.5 text-right font-medium">
                  <span aria-hidden className="mr-1 inline-block size-1.5 rounded-full bg-ios-pink/35 align-middle" />
                  Bid
                </th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map((level, row) => (
                <tr key={level}>
                  <th scope="row" className="text-left font-medium text-tertiary">
                    {level}
                  </th>
                  <td aria-hidden className="px-2">
                    <span className="flex flex-col gap-[3px]">
                      {charged && <Track share={Math.max(0.03, feeShare(charged[level], low, high))} tint="var(--ios-pink)" index={index} order={row} className="h-1.5" />}
                      {bid && <Track share={Math.max(0.03, feeShare(bid[level], low, high))} tint="color-mix(in oklab, var(--ios-pink) 35%, transparent)" index={index} order={row} className="h-1.5" />}
                    </span>
                  </td>
                  <td className="truncate text-right font-medium text-heading" title={charged ? `${stroopsToXlm(charged[level])} XLM` : "Unavailable"}>
                    {charged ? groupDigits(charged[level]) : "—"}
                  </td>
                  <td className="truncate text-right text-secondary" title={bid ? `${stroopsToXlm(bid[level])} XLM` : "Unavailable"}>
                    {bid ? groupDigits(bid[level]) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : loading ? (
          <Placeholder className="h-full w-full" />
        ) : (
          <p className="grid h-full place-items-center rounded-xl bg-fill-quaternary px-4 text-center text-[12px] text-tertiary">The network did not report its fee percentiles.</p>
        )}
      </div>
      {charged && (
        <p className={`${META} mt-1.5`}>
          Charged from {groupDigits(charged.min)} to {groupDigits(charged.max)}
          <span className="@max-[319px]:hidden"> · most common {groupDigits(charged.mode)}</span>
        </p>
      )}
    </Widget>
  );
}
