"use client";
import { Suspense, useCallback, useMemo, useState } from "react";
import { CexCandleCanvasLazy } from "./cex-candle-canvas-lazy";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft16Regular, ChevronRight16Regular, DataWhisker20Regular } from "@fluentui/react-icons";
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  CardFooter,
} from "@/components/ui/card";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableHeader,
  TableHead,
  TableRow,
  TableBody,
  TableCell,
} from "@/components/ui/table";
import { EXPLORER_NETWORK, IS_MAINNET } from "@/lib/orion-origin.mjs";
import { useCexLatest } from "@/hooks/use-cex-prices";
import { useHistoryScope } from "@/hooks/use-history-scope";
import { cachedRead, useExplorerQuery } from "@/hooks/use-explorer-query";
import {
  candlePath,
  loadCexCandleHistory,
  quoteIsStale,
  cexPriceLabel as priceLabel,
  CEX_INTERVAL_SECONDS,
  type CexRange,
  type CexInterval,
  type CexQuote,
  type CexCandle,
} from "@/lib/cex-prices";
import { AssetIcon } from "./asset-icon";
import { QueryError } from "./discovery-ui";
import { ChangePill } from "@/widgets/stellar/_parts";
import { RecordEmpty } from "./record-feed";
import { cn } from "@/lib/utils";
import { CHART_CANDLES, METRIC_HEADLINE } from "@/lib/ui-classes";
const ranges: [CexRange, string][] = [
  ["1", "1D"],
  ["7", "7D"],
  ["30", "30D"],
  ["365", "1Y"],
  ["all", "All"],
];
const intervals: CexInterval[] = ["5m", "15m", "1h", "4h", "1d"];
const defaultInterval: Record<CexRange, CexInterval> = {
  "1": "5m",
  "7": "5m",
  "30": "4h",
  "365": "1d",
  all: "1d",
};
const fits = (range: CexRange, interval: CexInterval) =>
  range === "all"
    ? interval === "1d"
    : (Number(range) * 86400) / CEX_INTERVAL_SECONDS[interval] <= 5000;
const utc = (timestamp: string) =>
  new Date(timestamp).toLocaleString("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }) + " UTC";
/**
 * The XLM reference chart's state: range, interval, quote and style (in the
 * URL when `syncUrl` is set), the candle history for them and the live quote.
 * The full sheet and the board's widget both read it, so they cannot disagree.
 */
export function useCexPriceChart(syncUrl = false) {
  const [visibleRange, setVisibleRange] = useState<{
    from: number;
    to: number;
  } | null>(null);
  const params = useSearchParams(),
    router = useRouter(),
    pathname = usePathname();
  const [local, setLocal] = useState({
    range: "7",
    interval: defaultInterval["7"] as string,
    quote: "USD",
    style: "candles",
  });
  const get = (key: keyof typeof local) =>
    syncUrl ? (params.get("price_" + key) ?? local[key]) : local[key];
  const rawRange = get("range"),
    range = ranges.some(([r]) => r === rawRange) ? (rawRange as CexRange) : "7";
  const rawInterval = get("interval"),
    interval =
      intervals.includes(rawInterval as CexInterval) &&
      fits(range, rawInterval as CexInterval)
        ? (rawInterval as CexInterval)
        : defaultInterval[range];
  const quote: CexQuote = get("quote") === "BTC" ? "BTC" : "USD";
  const style: "area" | "candles" = get("style") === "area" ? "area" : "candles";
  const [reset, setReset] = useState(0),
    [crosshair, setCrosshair] = useState<CexCandle | null>(null),
    [showData, setShowData] = useState(false),
    [page, setPage] = useState(0);
  const update = (changes: Partial<typeof local>) => {
    if (syncUrl) {
      const next = new URLSearchParams(params);
      Object.entries(changes).forEach(([k, v]) => next.set("price_" + k, v));
      router.replace(pathname + "?" + next, { scroll: false });
    } else setLocal((old) => ({ ...old, ...changes }));
    setCrosshair(null);
    setVisibleRange(null);
    setPage(0);
  };
  const latest = useCexLatest();
  const [initialTime] = useState(() => Date.now());
  const now = latest.updatedAt ?? initialTime;
  const day = Math.floor(now / 86400000);
  const path = candlePath(interval, quote, range, day * 86400000);
  const readHistory = useHistoryScope(path);
  const loader = useCallback(
    (fresh: boolean) =>
      readHistory(control => loadCexCandleHistory(path, interval, quote, page => cachedRead(page, fresh), control)),
    [path, interval, quote, readHistory],
  );
  const history = useExplorerQuery(path, loader, { refreshInterval: 300000 });
  const records = useMemo(() => history.data?.records ?? [], [history.data]);
  const missingIntervals = useMemo(
    () =>
      records.reduce(
        (sum, bar, i) =>
          sum +
          (i
            ? Math.max(
                0,
                Math.floor(
                  (bar.unix_ts - records[i - 1].unix_ts) /
                    CEX_INTERVAL_SECONDS[interval],
                ) - 1,
              )
            : 0),
        0,
      ),
    [records, interval],
  );
  const last = records.at(-1),
    hovered =
      crosshair
        ? records.find((r) => r.unix_ts === crosshair.unix_ts) ?? null
        : null,
    bar = hovered ?? last;
  const spot = latest.data?.quote[quote === "BTC" ? "btc" : "usd"];
  const stale = latest.data && quoteIsStale(latest.data, now, quote);
  const change = spot?.percent_change_24h;
  const resetKey =
    reset +
    day * 100000 +
    ranges.findIndex(([r]) => r === range) * 1000 +
    intervals.indexOf(interval) * 100 +
    (quote === "BTC" ? 10 : 0);
  const tableRecords = useMemo(
    () =>
      showData ? [...records].reverse().slice(page * 50, (page + 1) * 50) : [],
    [showData, records, page],
  );
  return {
    range,
    interval,
    quote,
    style,
    update,
    latest,
    history,
    records,
    missingIntervals,
    bar,
    spot,
    stale,
    change,
    resetKey,
    resetZoom: () => setReset((v) => v + 1),
    setCrosshair,
    visibleRange,
    setVisibleRange,
    showData,
    setShowData,
    page,
    setPage,
    tableRecords,
    now,
  };
}
export const CEX_RANGES = ranges;
/** The interval each range opens with. */
export const CEX_DEFAULT_INTERVAL = defaultInterval;
export const cexUtc = utc;

export function CexPriceChart({ syncUrl = false }: { syncUrl?: boolean }) {
  if (!IS_MAINNET) return (
    <Card>
      <CardHeader><CardTitle>XLM reference price</CardTitle></CardHeader>
      <CardContent><p className="text-sm text-muted-foreground">Exchange prices are unavailable for Stellar {EXPLORER_NETWORK.label} XLM.</p></CardContent>
    </Card>
  );
  return <CexMarketChart syncUrl={syncUrl} />;
}

function CexMarketChart({ syncUrl }: { syncUrl: boolean }) {
  const {
    range,
    interval,
    quote,
    style,
    update,
    latest,
    history,
    records,
    missingIntervals,
    bar,
    spot,
    stale,
    change,
    resetKey,
    resetZoom,
    setCrosshair,
    visibleRange,
    setVisibleRange,
    showData,
    setShowData,
    page,
    setPage,
    tableRecords,
    now,
  } = useCexPriceChart(syncUrl);
  return (
    <Card className="min-w-0 gap-0 overflow-hidden" data-slot="cex-price-chart">
      <CardHeader className="gap-4 pb-(--card-spacing)">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <AssetIcon asset="XLM" className="size-9" />
            <div>
              <CardTitle>
                <h2>
                  Stellar{" "}
                  <span className="font-normal text-muted-foreground">
                    XLM / {quote}
                  </span>
                </h2>
              </CardTitle>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Centralized exchange reference · Orion
              </p>
            </div>
          </div>
          <ToggleGroup
            type="single"
            value={quote}
            onValueChange={(v) => v && update({ quote: v })}
            variant="outline"
            size="sm"
            aria-label="Price quote"
          >
            <ToggleGroupItem value="USD">USD</ToggleGroupItem>
            <ToggleGroupItem value="BTC">BTC</ToggleGroupItem>
          </ToggleGroup>
        </div>
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <p
            className={METRIC_HEADLINE}
            data-slot="cex-spot-price"
          >
            {spot
              ? (quote === "USD" ? "$" : "") + priceLabel(spot.price, quote)
              : "—"}
          </p>
          {change !== undefined && (
            <span className="flex items-baseline gap-1">
              <ChangePill value={change} unavailable="Price comparison unavailable" />
              <span className="text-xs text-muted-foreground">24h</span>
            </span>
          )}
          {(stale || history.data?.stale || latest.stale) && (
            <Badge variant="outline">Stale reference</Badge>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
          <ToggleGroup
            type="single"
            value={range}
            onValueChange={(v) =>
              v &&
              update({ range: v, interval: defaultInterval[v as CexRange] })
            }
            variant="outline"
            size="sm"
            aria-label="Price range"
          >
            {ranges.map(([value, label]) => (
              <ToggleGroupItem key={value} value={value}>
                {label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={interval}
              onValueChange={(v) => update({ interval: v })}
            >
              <SelectTrigger
                size="sm"
                className="w-21"
                aria-label="Candle interval"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {intervals.map((value) => (
                    <SelectItem
                      key={value}
                      value={value}
                      disabled={!fits(range, value)}
                    >
                      {value}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            <ToggleGroup
              type="single"
              value={style}
              onValueChange={(v) => v && update({ style: v })}
              variant="outline"
              size="sm"
              aria-label="Price chart style"
            >
              <ToggleGroupItem value="candles">Candles</ToggleGroupItem>
              <ToggleGroupItem value="area">Area</ToggleGroupItem>
            </ToggleGroup>
          </div>
        </div>
      </CardHeader>
      <CardContent className="px-0">
        {latest.error && (
          <div className="px-(--card-spacing) py-2">
            <QueryError error={latest.error} retry={latest.retry} />
          </div>
        )}
        <div
          className="flex min-h-12 flex-wrap items-center gap-x-4 gap-y-1 border-y px-(--card-spacing) py-2 text-xs tabular-nums text-muted-foreground"
          aria-live="off"
          data-slot="cex-ohlc"
        >
          {bar ? (
            <>
              <span>
                {utc(bar.timestamp)}
                {Date.parse(bar.time_close) > now ? " · Open candle" : ""}
              </span>
              {(["open", "high", "low", "close"] as const).map((key) => (
                <span key={key}>
                  {key[0].toUpperCase()}{" "}
                  <span className="text-foreground">
                    {priceLabel(bar[key], quote)}
                  </span>
                </span>
              ))}
            </>
          ) : (
            <span>
              {history.loading
                ? "Loading candles…"
                : "No candle observations returned"}
            </span>
          )}
        </div>
        {history.error && (
          <div className="p-(--card-spacing)">
            <QueryError error={history.error} retry={history.retry} />
          </div>
        )}
        {history.loading ? (
          <Skeleton className={cn("w-full rounded-none", CHART_CANDLES)} />
        ) : records.length ? (
          <Suspense fallback={<Skeleton className={cn("w-full rounded-none", CHART_CANDLES)} />}>
          <CexCandleCanvasLazy
            records={records}
            quote={quote}
            style={style}
            reset={resetKey}
            onCrosshair={setCrosshair}
            onVisibleRange={(range) =>
              setVisibleRange((old) =>
                old?.from === range?.from && old?.to === range?.to
                  ? old
                  : range,
              )
            }
          />
          </Suspense>
        ) : !history.error ? (
          <RecordEmpty
            title="No price observations"
            description="No prices were observed in this period."
            icon={<DataWhisker20Regular />}
            className={cn("min-h-0 py-6", CHART_CANDLES)}
          />
        ) : null}
        <div className="flex flex-wrap items-center justify-between gap-2 px-(--card-spacing) py-2 text-xs text-muted-foreground">
          <span>
            {visibleRange && (
              <span className="block" data-slot="cex-visible-range">
                {new Date(visibleRange.from * 1000).toLocaleDateString(
                  "en-GB",
                  {
                    timeZone: "UTC",
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  },
                )}{" "}
                –{" "}
                {new Date(visibleRange.to * 1000).toLocaleDateString("en-GB", {
                  timeZone: "UTC",
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                })}
              </span>
            )}
            {records.length.toLocaleString()} candles · UTC
            {missingIntervals > 0 &&
              ` · ${missingIntervals.toLocaleString()} missing interval${missingIntervals === 1 ? "" : "s"}`}
            {history.data?.coverage.complete === false
              ? " · Partial source coverage"
              : ""}
          </span>
          <div className="flex gap-1">
            <Button
              variant="ghost"
              size="xs"
              onClick={resetZoom}
            >
              Reset zoom
            </Button>
            <Button
              variant="ghost"
              size="xs"
              aria-expanded={showData}
              onClick={() => setShowData((v) => !v)}
            >
              {showData ? "Hide" : "View"} price data
            </Button>
          </div>
        </div>
        {showData && (
          <div className="border-t">
            <Table aria-label="XLM OHLC price data">
              <TableHeader>
                <TableRow>
                  <TableHead>Open time · UTC</TableHead>
                  {["Open", "High", "Low", "Close"].map((label) => (
                    <TableHead key={label} className="text-right tabular-nums">
                      {label} · {quote}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {tableRecords.map((r) => (
                  <TableRow key={r.unix_ts}>
                    <TableCell className="whitespace-nowrap">
                      {utc(r.timestamp)}
                    </TableCell>
                    {(["open", "high", "low", "close"] as const).map((key) => (
                      <TableCell
                        key={key}
                        className="text-right font-mono tabular-nums"
                      >
                        {String(r[key])}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <div className="flex items-center justify-end gap-2 p-(--card-spacing) text-xs">
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label="Previous price data page"
                disabled={page === 0}
                onClick={() => setPage((v) => v - 1)}
              >
                <ChevronLeft16Regular />
              </Button>
              <span className="tabular-nums">
                Page {page + 1} of {Math.max(1, Math.ceil(records.length / 50))}
              </span>
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label="Next price data page"
                disabled={(page + 1) * 50 >= records.length}
                onClick={() => setPage((v) => v + 1)}
              >
                <ChevronRight16Regular />
              </Button>
            </div>
          </div>
        )}
      </CardContent>
      <CardFooter className="flex flex-wrap items-center justify-between gap-2 text-xs leading-relaxed text-muted-foreground">
        <div>
          {spot
            ? "Quote observed " + utc(spot.last_updated_at)
            : latest.error
              ? "Current quote unavailable"
              : "Loading current quote…"}
          <p>
            OHLC reference prices, not Stellar DEX execution prices. Current
            candle is incomplete.
          </p>
          {history.data?.sampled && (
            <p data-slot="cex-sampled-note">
              5-minute candles group Orion’s price samples, taken one to five
              minutes apart, into UTC buckets: highs and lows cover sampled
              prices only.
            </p>
          )}
        </div>
      </CardFooter>
    </Card>
  );
}
