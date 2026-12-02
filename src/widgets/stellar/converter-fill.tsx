"use client";

import { BookNumber20Filled } from "@fluentui/react-icons";
import { Widget, WidgetHeader } from "@/motion/widget";
import { XLM_UNIT, amountText, divide, groupDigits, multiply, ratio, rateText, type Ratio } from "@/lib/converter";
import { estimateMarketFill, MAX_ORDER_BOOK_LEVELS, type MarketOrderBook } from "@/lib/market-detail";
import { formatStellarAmount, STROOPS_PER_UNIT } from "@/lib/stellar-amount";
import { ExactText } from "./_markets-parts";
import { HERO, META, OpenLink, Placeholder, UNIT } from "./_parts";

const utcTime = (at: number) =>
  new Date(at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "UTC" }) + " UTC";
// Atomic units carry Stellar's seven decimal places; trailing zeros go.
const trimmed = (units: bigint) => groupDigits(formatStellarAmount(units).replace(/\.?0+$/, ""));

/**
 * Stellar · large. What selling the amount into the direct order book returns
 * now: the proceeds as the hero, how far they fall short of the mid-market
 * value, the average price and the levels it takes. AMM pools and multi-hop
 * routes are not in the book, so it says so.
 */
export function ConverterFillWidget({
  index,
  from,
  to,
  amount,
  mid,
  reading,
  loading,
  error,
  href,
}: {
  index?: number;
  from: string;
  to: string;
  /** The amount in atomic units; null when it has more than seven decimals or is zero. */
  amount: bigint | null;
  /** Mid-market units of `to` per `from`, to measure the fill against. */
  mid: Ratio | null;
  reading?: { levels: MarketOrderBook; startedAt: number };
  loading: boolean;
  error?: string;
  href: string;
}) {
  const estimate = reading && amount !== null ? estimateMarketFill(reading.levels, "sell", amount, MAX_ORDER_BOOK_LEVELS) : null;
  const filled = estimate?.status === "estimate" ? estimate : null;
  // Proceeds against the mid-market value of the part that filled, for display.
  // Both sides are Stellar assets, so XLM's seven-place precision fits the mid-market value too.
  const midValue = filled && mid ? multiply(ratio(filled.filled, STROOPS_PER_UNIT), mid) : null;
  const versus = filled && midValue ? divide(ratio(filled.quote, STROOPS_PER_UNIT), midValue) : null;
  const gap = versus ? Number((versus.n - versus.d) * BigInt(1_000_000) / versus.d) / 10_000 : null;
  const note = amount === null
    ? "Stellar amounts carry up to seven decimals; enter a positive amount within that."
    : error && !reading
      ? "The order book could not be read."
      : estimate?.status === "empty"
        ? `No one is bidding ${to} for ${from} in the order book.`
        : estimate?.status === "dust"
          ? "This amount is below the book's atomic precision."
          : estimate?.status === "inconsistent"
            ? "The order book returned crossed or unordered levels."
            : null;
  return (
    <Widget size="large" index={index} label={`Order book fill for ${from} to ${to}`}>
      <WidgetHeader
        icon={<BookNumber20Filled />}
        tint="var(--ios-blue)"
        title="Order book fill"
        subtitle={`Selling ${from} for ${to} now`}
        extra={<OpenLink href={href} label={`Open the ${from} / ${to} market`} />}
      />
      <div className="mt-4 flex min-w-0 items-baseline gap-1.5">
        {loading ? <Placeholder className="h-7 w-32" /> : filled ? (
          <ExactText text={trimmed(filled.quote)} className={`${HERO} min-w-0 truncate tabular`} title={`${formatStellarAmount(filled.quote)} ${to}`} />
        ) : <span className={HERO}>—</span>}
        <span className={UNIT}>{to}</span>
      </div>
      <p className={META}>
        {loading ? "Reading the order book…" : filled
          ? `For ${trimmed(filled.filled)} ${from}, filled against the best bids first`
          : note ?? "No estimate"}
      </p>
      {filled && (
        <dl className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 text-[13px] tabular">
          <dt className="border-t-[0.5px] border-split py-2 text-secondary">At mid-market</dt>
          <dd className="truncate border-t-[0.5px] border-split py-2 text-right text-heading">
            {midValue ? `${amountText(midValue, XLM_UNIT)} ${to}` : "—"}
          </dd>
          <dt className="border-t-[0.5px] border-split py-2 text-secondary">Versus mid-market</dt>
          <dd className={`border-t-[0.5px] border-split py-2 text-right font-semibold ${gap !== null && gap < -1 ? "text-ios-orange" : "text-heading"}`}>
            {gap === null ? "—" : `${gap > 0 ? "+" : ""}${gap.toFixed(2)}%`}
          </dd>
          <dt className="border-t-[0.5px] border-split py-2 text-secondary">Average price</dt>
          <dd className="truncate border-t-[0.5px] border-split py-2 text-right font-mono text-heading" title={`${filled.average.n}/${filled.average.d} ${to} per ${from}`}>
            {rateText(ratio(BigInt(filled.average.n), BigInt(filled.average.d)))}
          </dd>
          <dt className="border-t-[0.5px] border-split py-2 text-secondary">Impact vs best bid</dt>
          <dd className="border-t-[0.5px] border-split py-2 text-right text-heading">{filled.impactBps} bps</dd>
          <dt className="border-t-[0.5px] border-split py-2 text-secondary">Price levels used</dt>
          <dd className="border-t-[0.5px] border-split py-2 text-right text-heading">{filled.levels} of {reading!.levels.bids.length}</dd>
          {filled.remaining > BigInt(0) && <>
            <dt className="border-t-[0.5px] border-split py-2 text-ios-orange">Unfilled</dt>
            <dd className="truncate border-t-[0.5px] border-split py-2 text-right text-ios-orange">{trimmed(filled.remaining)} {from}</dd>
          </>}
        </dl>
      )}
      <p className={`${META} mt-auto whitespace-normal`}>
        Stellar DEX order book, up to {MAX_ORDER_BOOK_LEVELS} levels. AMM pools and multi-hop routes are not included.
        {reading && <> Read <time dateTime={new Date(reading.startedAt).toISOString()}>{utcTime(reading.startedAt)}</time>.</>}
      </p>
    </Widget>
  );
}
