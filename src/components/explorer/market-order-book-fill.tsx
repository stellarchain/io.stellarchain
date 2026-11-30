"use client";

import { useEffect, useId, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { assetCode } from "@/lib/explorer-discovery";
import { estimateMarketFill, marketFillAmount, marketRatioPrice, marketUtc, MAX_MARKET_FILL_AMOUNT, type MarketFillSide, type MarketOrderBook } from "@/lib/market-detail";
import type { MarketIdentity } from "@/lib/market-identity";
import { formatStellarAmount } from "@/lib/stellar-amount";

type Reading = { levels: MarketOrderBook; startedAt: number };
type FillProps = { identity: MarketIdentity; limit: number; stale: boolean; held: boolean };
const STALE_READ_MS = 30_000;

export function MarketOrderBookFill({ reading, ...props }: FillProps & { reading?: Reading }) {
  return <Dialog>
    <DialogTrigger asChild><Button type="button" variant="outline" size="sm" disabled={!reading}>Estimate fill</Button></DialogTrigger>
    <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-md">
      <DialogHeader>
        <DialogTitle>Estimate a Stellar DEX fill</DialogTitle>
        <DialogDescription>From up to {props.limit} order book levels per side. Estimates exclude fees and changes after the read.</DialogDescription>
      </DialogHeader>
      {reading ? <FillDetails reading={reading} {...props} /> : <p role="status">Order book unavailable.</p>}
    </DialogContent>
  </Dialog>;
}

function FillDetails({ reading, identity, limit, stale, held }: FillProps & { reading: Reading }) {
  const id = useId(), base = assetCode(identity.base), quote = assetCode(identity.counter);
  const [side, setSide] = useState<MarketFillSide>("buy");
  const [input, setInput] = useState("");
  const [expiredRead, setExpiredRead] = useState<number>();
  const { startedAt, levels } = reading;
  useEffect(() => {
    const expiry = window.setTimeout(() => setExpiredRead(startedAt), Math.max(0, startedAt + STALE_READ_MS - Date.now()));
    return () => window.clearTimeout(expiry);
  }, [startedAt]);

  const requested = marketFillAmount(input);
  const invalid = input.trim().length > 0 && requested === null;
  const estimate = requested === null ? null : estimateMarketFill(levels, side, requested, limit);
  const observed = new Date(startedAt).toISOString();
  const status = estimate?.status;
  return <div className="grid min-w-0 gap-4">
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-tertiary">
      <span>Requested <time dateTime={observed}>{marketUtc(observed)}</time></span>
      {(stale || expiredRead === startedAt) && <Badge variant="secondary">Stale snapshot</Badge>}
      {held && <Badge variant="secondary">Held snapshot</Badge>}
    </div>
    <FieldGroup className="gap-3">
      <ToggleGroup type="single" aria-label="Order side" value={side} onValueChange={value => {
        if (value === "buy" || value === "sell") setSide(value);
      }}>
        <ToggleGroupItem value="buy">Buy {base}</ToggleGroupItem>
        <ToggleGroupItem value="sell">Sell {base}</ToggleGroupItem>
      </ToggleGroup>
      <Field data-invalid={invalid || undefined} className="gap-1.5">
        <FieldLabel htmlFor={id}>Amount in {base}</FieldLabel>
        <Input id={id} inputMode="decimal" maxLength={64} autoComplete="off" value={input}
          onChange={event => setInput(event.target.value)} aria-invalid={invalid || undefined} aria-describedby={invalid ? `${id}-help` : undefined} />
        {invalid && <FieldDescription id={`${id}-help`}>Enter a positive amount up to {MAX_MARKET_FILL_AMOUNT} with at most seven decimal places.</FieldDescription>}
      </Field>
    </FieldGroup>
    {estimate && <div className="min-w-0" aria-live="polite">
      {estimate.status === "estimate" ? <>
        {estimate.remaining > BigInt(0) && <p className="mb-2 text-sm text-secondary">
          {estimate.capped ? `The ${limit}-level capture covers part of this size.` : "Captured levels cover part of this size."}
        </p>}
        <dl className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-x-3 gap-y-2 border-t border-split pt-3 text-sm">
          <dt>Estimated {side === "buy" ? "cost" : "proceeds"}</dt><dd className="text-right font-mono break-all text-heading">{formatStellarAmount(estimate.quote)} {quote}</dd>
          <dt>Base filled</dt><dd className="text-right font-mono break-all">{formatStellarAmount(estimate.filled)} {base}</dd>
          {estimate.remaining > BigInt(0) && <><dt>Unfilled base</dt><dd className="text-right font-mono break-all">{formatStellarAmount(estimate.remaining)} {base}</dd></>}
          <dt>Average price</dt><dd title={`${estimate.average.n}/${estimate.average.d} ${quote} per ${base}`} className="text-right font-mono break-all">{marketRatioPrice(estimate.average)} {quote}/{base}</dd>
          <dt>Impact vs best {side === "buy" ? "ask" : "bid"}</dt><dd className="text-right font-mono break-all">{estimate.impactBps} bps</dd>
          <dt>Price levels used</dt><dd className="text-right font-mono">{estimate.levels}</dd>
        </dl>
      </> : <p className="text-sm text-secondary">{status === "empty" ? `The snapshot contains no ${side === "buy" ? "asks" : "bids"}.`
        : status === "dust" ? "The selected size and visible liquidity are too small at Stellar’s atomic precision."
          : "The snapshot contains inconsistent price or amount evidence."}</p>}
    </div>}
  </div>;
}
