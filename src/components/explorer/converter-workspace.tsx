"use client";

import { useCallback, useId, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { ArrowSwap20Regular } from "@fluentui/react-icons";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useConverterBook, useConverterHistory, useConverterLegs, type ConverterHistoryDays, type LegState } from "@/hooks/use-converter-legs";
import { useDisplayCurrency } from "@/hooks/use-display-currency";
import {
  QUICK_AMOUNTS, REFERENCE_CURRENCIES, XLM_UNIT, amountText, convertAmount, decimalRatio, groupDigits, multiply,
  pairLabels, parseConverterAmount, parseConverterUnit, plainAmount, ratio, rateText, sameUnit, splitEmphasis, stellarAtomicAmount,
  unitCode, unitIssuer, unitParam,
  type ConverterUnit, type RateSource, type Ratio,
} from "@/lib/converter";
import { NOTABLE_ASSETS, USDC, assetCode } from "@/lib/explorer-discovery";
import { marketHref } from "@/lib/market-identity";
import { IS_MAINNET } from "@/lib/orion-origin.mjs";
import { formatUtcDay } from "@/lib/date-format";
import { Sheet } from "@/widgets/stellar/_parts";
import { ConverterFillWidget } from "@/widgets/stellar/converter-fill";
import { ConverterHistoryWidget } from "@/widgets/stellar/converter-history";
import { ConverterUnitsWidget } from "@/widgets/stellar/converter-units";
import { ConverterUnitPicker, UnitGlyph, UnitIssuer, knownChoice, useUnitLabel } from "./converter-unit-picker";

const EURC = NOTABLE_ASSETS.find(([code]) => code === "EURC")!;
/** The units a reader checks most, shown together beside the conversion. */
const POPULAR: ConverterUnit[] = IS_MAINNET
  ? [
      XLM_UNIT,
      ...REFERENCE_CURRENCIES.map((code): ConverterUnit => ({ kind: "reference", code })),
      { kind: "asset", id: USDC },
      { kind: "asset", id: `${EURC[0]}:${EURC[2]}` },
    ]
  : [XLM_UNIT];
const ONE = ratio(BigInt(1), BigInt(1));
const ready = (state: LegState) => (state.status === "ready" ? state.leg : null);

const utcTime = (at: string | number) =>
  new Date(at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC";

/**
 * Units and amount live in the query (`?amount=&from=&to=`), so a conversion
 * has a link. Without a target, the header's display currency is used.
 */
function useConverterLink() {
  const params = useSearchParams(), pathname = usePathname(), display = useDisplayCurrency();
  const fallback: ConverterUnit = { kind: "reference", code: display };
  const from = parseConverterUnit(params.get("from")) ?? XLM_UNIT;
  let to = parseConverterUnit(params.get("to")) ?? fallback;
  if (sameUnit(from, to)) to = sameUnit(from, XLM_UNIT) ? fallback : XLM_UNIT;
  const write = useCallback((next: Record<string, string>) => {
    const query = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries(next)) query.set(key, value);
    window.history.replaceState(null, "", `${pathname}?${query}`);
  }, [pathname]);
  return { from, to, amount: params.get("amount"), write };
}

export function ConverterWorkspace() {
  const id = useId();
  const link = useConverterLink();
  const { from, to, write } = link;
  const [text, setText] = useState(() => link.amount ?? "1");
  const amount = parseConverterAmount(text);
  const fromLabel = useUnitLabel(from), toLabel = useUnitLabel(to);
  // Beside amounts a code is enough until both sides share one.
  const [fromCode, toCode] = pairLabels(from, to);
  const legs = useConverterLegs([from, to, ...POPULAR]);
  const fromLeg = legs.legOf(from), toLeg = legs.legOf(to);
  const rate = convertAmount(ONE, ready(fromLeg), ready(toLeg));
  const inverse = convertAmount(ONE, ready(toLeg), ready(fromLeg));
  const value = amount && rate ? multiply(amount, rate) : null;
  const pending = [fromLeg, toLeg].find((state) => state.status !== "ready");

  const onChain = from.kind === "asset" && to.kind === "asset";
  const book = useConverterBook(onChain ? from.id : null, onChain ? to.id : null);
  const [days, setDays] = useState<ConverterHistoryDays>(30);
  const history = useConverterHistory(from, to, days);
  const atomic = stellarAtomicAmount(text);

  const choose = (side: "from" | "to") => (unit: ConverterUnit) => {
    const other = side === "from" ? to : from;
    if (sameUnit(unit, other)) write({ from: unitParam(to), to: unitParam(from) });
    else write({ [side]: unitParam(unit) });
  };
  const swap = () => write({ from: unitParam(to), to: unitParam(from) });
  const sources = dedupe([...(ready(fromLeg)?.sources ?? []), ...(ready(toLeg)?.sources ?? [])]);
  const amountShown = amount ? amountText(amount, from) : null;
  const [lead, tail] = value ? splitEmphasis(amountText(value, to)) : ["", ""];

  // Six rows: one column of six, or two of three on a widened cell.
  const others = POPULAR.filter((unit) => !sameUnit(unit, from)).slice(0, 6);
  return (
    <>
      <Sheet index={0} aria-label="Currency converter" data-slot="converter" className="flex flex-col gap-6 p-4 sm:p-6">
        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)] md:items-end">
          <Field data-invalid={!amount || undefined} className="gap-1.5">
            <FieldLabel htmlFor={`${id}-amount`}>Amount</FieldLabel>
            <Input
              id={`${id}-amount`}
              inputMode="decimal"
              autoComplete="off"
              spellCheck={false}
              maxLength={48}
              value={text}
              aria-invalid={!amount || undefined}
              aria-describedby={!amount ? `${id}-amount-help` : undefined}
              onChange={(event) => {
                setText(event.target.value);
                if (parseConverterAmount(event.target.value)) write({ amount: plainAmount(event.target.value) });
              }}
              className="h-12 rounded-xl text-[17px] font-semibold tabular"
            />
          </Field>
          <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-2">
            <Field className="min-w-0 gap-1.5">
              <FieldLabel htmlFor={`${id}-from`}>From</FieldLabel>
              <ConverterUnitPicker id={`${id}-from`} label="From" value={from} onChange={choose("from")} />
            </Field>
            <Button type="button" variant="ghost" size="icon" onClick={swap} aria-label="Swap the two currencies" className="mb-1 size-10 rounded-full bg-fill-tertiary hover:bg-fill-secondary">
              <ArrowSwap20Regular aria-hidden />
            </Button>
            <Field className="min-w-0 gap-1.5">
              <FieldLabel htmlFor={`${id}-to`}>To</FieldLabel>
              <ConverterUnitPicker id={`${id}-to`} label="To" value={to} onChange={choose("to")} />
            </Field>
          </div>
        </div>
        {!amount && (
          <FieldDescription id={`${id}-amount-help`} className="-mt-4">Enter an amount such as 1,250.50.</FieldDescription>
        )}

        <div aria-live="polite" aria-atomic="true" data-slot="converter-result" className="flex min-w-0 flex-col gap-2">
          <p className="text-[15px] text-secondary tabular">
            {amountShown ?? "—"} {fromLabel.code}{" "}
            <span className="text-tertiary">
              {fromLabel.name}
              {unitIssuer(from) && " · "}
              <UnitIssuer unit={from} className="text-xs" />
            </span>{" "}
            =
          </p>
          {value ? (
            <p className="min-w-0 text-[34px] leading-[1.05] font-semibold tracking-tight [overflow-wrap:anywhere] text-heading tabular sm:text-[46px]">
              <span key={lead + tail} className="tick motion-reduce:animate-none">
                {lead}
                {tail && <span className="text-tertiary">{tail}</span>}
              </span>{" "}
              <span className="text-[20px] font-medium tracking-normal text-secondary sm:text-[24px]">{toLabel.code}</span>{" "}
              <UnitIssuer unit={to} className="text-xs font-normal tracking-normal text-tertiary" />
            </p>
          ) : pending?.status === "loading" ? (
            <Skeleton className="h-11 w-64 max-w-full rounded-lg sm:h-12" />
          ) : (
            <div className="flex flex-col items-start gap-2">
              <p className="text-[34px] leading-none font-semibold text-tertiary sm:text-[46px]">—</p>
              {pending && <p className="text-sm text-secondary">{pending.reason}</p>}
              {pending?.status === "error" && <Button type="button" variant="outline" size="sm" onClick={pending.retry}>Try again</Button>}
            </div>
          )}
          {rate && inverse && (
            <div className="flex flex-col gap-0.5 text-sm text-secondary tabular sm:flex-row sm:gap-5">
              <span>1 {fromCode} = {rateText(rate)} {toCode}</span>
              <span>1 {toCode} = {rateText(inverse)} {fromCode}</span>
            </div>
          )}
        </div>

        <footer className="flex flex-col gap-2 border-t-[0.5px] border-split pt-4 text-xs text-tertiary">
          {sources.length > 0 && (
            <ul aria-label="Rate sources" className="flex flex-wrap gap-1.5">
              {sources.map((source) => <SourceChip key={sourceKey(source)} source={source} />)}
            </ul>
          )}
          <p className="max-w-3xl text-pretty">
            A mid-market reference, not an offer. Currencies are priced through XLM&rsquo;s CEX reference price; Stellar
            assets through the Stellar DEX. While this page is open, order books are read every 30 seconds and the CEX
            reference every minute.
            {legs.stale && " The latest read failed, so the last rates read are shown."}
          </p>
        </footer>
      </Sheet>

      <div className="shelf-grid" role="region" aria-label="Conversion detail">
        <div className="bento">
          <ConverterHistoryWidget
            index={1}
            // The board has two, four or six columns. With the fill: a row of its own on four,
            // a third of the row on six. With the list alone: half the row on four, two thirds on six.
            className={onChain ? "@min-[832px]:col-span-4 @min-[1256px]:col-span-2" : "@min-[1256px]:col-span-4"}
            from={fromCode}
            to={toCode}
            days={days}
            onDays={setDays}
            points={history.data ?? []}
            loading={history.loading}
            error={history.error}
            unavailable={!IS_MAINNET && (from.kind === "reference" || to.kind === "reference") ? "Daily XLM prices in currencies are published on Mainnet only." : undefined}
            retry={history.retry}
          />
          {onChain && (
            <ConverterFillWidget
              index={2}
              from={fromCode}
              to={toCode}
              amount={atomic}
              mid={rate}
              reading={book.data}
              loading={book.loading}
              error={book.error}
              href={marketHref(from.id, to.id)}
            />
          )}
          {others.length > 0 && (
            <ConverterUnitsWidget
              index={3}
              amount={`${amountShown ?? "—"} ${fromLabel.code}`}
              rows={others.map((unit) => {
                const state = legs.legOf(unit);
                const converted = amount ? convertAmount(amount, ready(fromLeg), ready(state)) : null;
                const unitRate = convertAmount(ONE, ready(state), ready(fromLeg));
                const [unitLabel, sourceLabel] = pairLabels(unit, from);
                return {
                  key: unitParam(unit),
                  glyph: <UnitGlyph unit={unit} />,
                  code: unitCode(unit),
                  name: knownChoice(unit)?.name ?? "",
                  issuer: unitIssuer(unit),
                  value: converted ? amountText(converted, unit) : null,
                  rate: unitRate ? `1 ${unitLabel} = ${rateText(unitRate)} ${sourceLabel}` : undefined,
                  loading: !converted && (state.status === "loading" || fromLeg.status === "loading"),
                  reason: state.status === "unavailable" || state.status === "error" ? state.reason : undefined,
                  active: sameUnit(unit, to),
                  pick: () => choose("to")(unit),
                };
              })}
            />
          )}
        </div>
      </div>

      <Sheet index={4} aria-labelledby={`${id}-quick`} className="flex flex-col gap-4 p-4 sm:p-6">
        <header className="flex flex-col gap-1">
          <h2 id={`${id}-quick`} className="text-[15px] font-semibold text-heading">Quick conversions</h2>
          <p className="text-xs text-tertiary">At the mid-market rate above.</p>
        </header>
        <div className="grid gap-6 md:grid-cols-2">
          <QuickTable to={to} fromCode={fromCode} toCode={toCode} rate={rate} />
          <QuickTable to={from} fromCode={toCode} toCode={fromCode} rate={inverse} />
        </div>
      </Sheet>
    </>
  );
}

const sourceKey = (source: RateSource) =>
  source.kind === "cex" ? `cex:${source.quote}` : `${source.kind}:${source.base}:${source.counter}`;
function dedupe(sources: RateSource[]) {
  const seen = new Set<string>();
  return sources.filter((source) => !seen.has(sourceKey(source)) && !!seen.add(sourceKey(source)));
}

function SourceChip({ source }: { source: RateSource }) {
  const pair = source.kind === "cex" ? `XLM/${source.quote}` : `${assetCode(source.base)}/${assetCode(source.counter)}`;
  const at = source.kind === "trades" ? source.day : source.at;
  return (
    <li className="inline-flex h-6 items-center gap-1.5 rounded-full bg-fill-tertiary px-2.5 text-[11px] whitespace-nowrap text-secondary tabular">
      <span className="font-semibold text-heading">{pair}</span>
      <span>
        {source.kind === "cex" ? "CEX reference" : source.kind === "book" ? `Stellar DEX mid · spread ${(source.spread * 100).toFixed(2)}%` : "Stellar DEX day average"}
      </span>
      <time dateTime={new Date(at).toISOString()} className="text-tertiary">
        {source.kind === "trades" ? `${formatUtcDay(at)} UTC` : utcTime(at)}
      </time>
      {source.kind === "cex" && source.stale && <span className="font-semibold text-ios-orange">Stale</span>}
    </li>
  );
}

function QuickTable({ to, fromCode, toCode, rate }: { to: ConverterUnit; fromCode: string; toCode: string; rate: Ratio | null }) {
  return (
    <div className="min-w-0">
      <h3 className="pb-2 text-[13px] font-semibold text-heading">{fromCode} to {toCode}</h3>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{fromCode}</TableHead>
            <TableHead className="text-right">{toCode}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {QUICK_AMOUNTS.map((quantity) => {
            const converted = rate ? multiply(decimalRatio(quantity)!, rate) : null;
            return (
              <TableRow key={quantity}>
                <TableCell className="tabular">{groupDigits(quantity)} {fromCode}</TableCell>
                <TableCell className="text-right font-mono tabular text-heading">
                  {converted ? `${amountText(converted, to)} ${toCode}` : "—"}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

/** The frame the converter takes while the page reads its link. */
export function ConverterFallback() {
  return <div aria-hidden className="surface-widget h-72 min-w-0" />;
}
