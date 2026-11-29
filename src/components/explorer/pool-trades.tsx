"use client";

import { useCallback, useId } from "react";
import Link from "next/link";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cachedRead } from "@/hooks/use-explorer-query";
import { useInfiniteExplorerRead } from "@/hooks/use-infinite-explorer-read";
import { reportsPartialArchiveCoverage } from "@/lib/archive-coverage";
import { formatMarketDecimal } from "@/lib/asset-markets";
import { assetCode } from "@/lib/explorer-discovery";
import { marketDisplayDecimal, marketRatioPrice, marketUtc } from "@/lib/market-detail";
import { parsePoolTrades, poolTradesPath, validatePoolTradeContinuation, type PoolExecution } from "@/lib/pool-trades";
import { OrionHttpError } from "@/lib/orion-error";
import { number } from "@/lib/stellar-model";
import { RecordContinuation } from "./infinite-scroll";
import { RecordEmpty, RecordFeed, RecordStatus } from "./record-feed";

function ExecutionPrice({ price, unit }: { price: PoolExecution["price"]; unit: string }) {
  const id = useId();
  const ratio = `${price.n} / ${price.d} ${unit}`;
  return (
    <Popover>
      <PopoverTrigger className="min-h-8 min-w-0 break-all rounded-sm text-right outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label="Show exact execution price" aria-describedby={id}>
        ≈ {marketDisplayDecimal(marketRatioPrice(price), 12)}
      </PopoverTrigger>
      <span id={id} className="sr-only">{ratio}</span>
      <PopoverContent align="end" aria-label="Exact execution price" className="break-all font-mono tabular-nums">{ratio}</PopoverContent>
    </Popover>
  );
}

function PoolExecutionsTable({ executions, base, counter }: { executions: PoolExecution[]; base: string; counter: string }) {
  const baseCode = assetCode(base), counterCode = assetCode(counter);
  const sameCode = baseCode === counterCode;
  const baseLabel = sameCode ? `${baseCode} · ${base.split(":")[1]?.slice(0, 6) ?? "native"}` : baseCode;
  const counterLabel = sameCode ? `${counterCode} · ${counter.split(":")[1]?.slice(0, 6) ?? "native"}` : counterCode;
  const unit = `${counterLabel} per ${baseLabel}`;
  return (
    <Table className="table-fixed text-xs" aria-label="Pool executions">
      <TableHeader><TableRow>
        <TableHead className="w-[35%] whitespace-normal">Time · UTC</TableHead>
        <TableHead className="w-[39%] whitespace-normal text-right">Reserve amounts</TableHead>
        <TableHead className="whitespace-normal text-right">Price<span className="block text-tertiary">{unit}</span></TableHead>
      </TableRow></TableHeader>
      <TableBody>{executions.map(row => (
        <TableRow key={row.id}>
          <TableCell className="whitespace-normal">
            <time dateTime={row.closedAt} className="block tabular-nums">{marketUtc(row.closedAt)}</time>
            <Link href={`/operations/${row.operation}`} prefetch={false} aria-label={`Open trade operation ${row.operation}`}
              className="inline-flex min-h-6 max-w-full items-center break-all rounded-sm font-mono text-tertiary outline-none hover:text-primary focus-visible:ring-2 focus-visible:ring-ring">
              <span className="min-w-0">{row.operation}</span>
            </Link>
          </TableCell>
          <TableCell className="whitespace-normal break-all text-right font-mono tabular-nums">
            <div>{formatMarketDecimal(row.baseAmount)} <span className="font-sans text-tertiary">{baseLabel}</span></div>
            <div>{formatMarketDecimal(row.counterAmount)} <span className="font-sans text-tertiary">{counterLabel}</span></div>
          </TableCell>
          <TableCell className="whitespace-normal text-right font-mono tabular-nums">
            <ExecutionPrice price={row.price} unit={unit} />
          </TableCell>
        </TableRow>
      ))}</TableBody>
    </Table>
  );
}

export function PoolTrades({ id, base, counter }: { id: string; base: string; counter: string }) {
  const load = useCallback(async (path: string, fresh?: boolean) => {
    try {
      return await cachedRead(path, fresh, value => parsePoolTrades(value, id, base, counter));
    } catch (error) {
      if (error instanceof OrionHttpError && [404, 501].includes(error.status)) {
        throw Error(`Orion has no execution history available for this pool (${error.status}).`);
      }
      throw error;
    }
  }, [id, base, counter]);
  const read = useInfiniteExplorerRead(poolTradesPath(id), {
    read: load, live: false, validateNext: validatePoolTradeContinuation,
  });
  const rows = read.data?._embedded.records ?? [];
  const executions = rows.flatMap(row => row.execution ? [row.execution] : []);
  const omitted = rows.length - executions.length;
  const coverage = [read.data?.coverage, ...(read.continuationPages ?? []).map(page => page.coverage)];
  const incomplete = coverage.some(reportsPartialArchiveCoverage);
  const complete = !incomplete && coverage.every(page => page?.complete === true);
  const retainedFrom = coverage.flatMap(page => page?.retained_from ? [page.retained_from] : [])
    .reduce<string | null>((latest, at) => latest && Date.parse(latest) >= Date.parse(at) ? latest : at, null);

  return (
    <RecordFeed label="Pool trades" loading={read.loading} loadingLabel="Loading pool trades" count={executions.length}
      busy={read.loading || read.loadingMore}
      controls={read.data && <span>{number(executions.length)} trades loaded · newest first</span>}
      notice={<>
        <RecordStatus label="pool trades" error={read.error} retry={read.retry} stale={read.stale} />
        {read.data && (!complete || retainedFrom || omitted > 0) && <div role="note" className="space-y-1 text-[0.8125rem] text-secondary">
          {incomplete ? <p>Orion reports incomplete execution coverage for this pool.</p>
            : !complete && <p>Orion does not report complete historical execution coverage for this pool.</p>}
          {retainedFrom && <p>Orion reports a retention boundary at {marketUtc(retainedFrom)}.</p>}
          {omitted > 0 && <p>{number(omitted)} {omitted === 1 ? "source row could" : "source rows could"} not be verified for this pool.</p>}
        </div>}
      </>}
      empty={read.error ? null : omitted > 0
        ? <RecordEmpty title="No verified trades in the loaded pages" description="Orion returned rows whose execution evidence could not be matched to this pool." />
        : <RecordEmpty title="No trades returned" description="Orion returned an empty page for this pool." />}
      more={<RecordContinuation read={read} count={executions.length} auto={false} label="trades" />}
    >
      <PoolExecutionsTable executions={executions} base={base} counter={counter} />
    </RecordFeed>
  );
}
