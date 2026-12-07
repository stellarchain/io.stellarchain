"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronDown16Regular } from "@fluentui/react-icons";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ledgerCloseIntervals, ledgerWindowStats } from "@/lib/ledger-capacity";
import { number, relativeTime, utcDateTime, type Ledger } from "@/lib/stellar-model";
import { cn } from "@/lib/utils";
import { useFreshRows } from "@/hooks/use-fresh-rows";
import { LedgerCapacityBar } from "./ledger-capacity";
import { LedgerDetails } from "./record-activity-rows";

export function LedgerRecords({ ledgers, observed, now }: { ledgers: Ledger[]; observed: Ledger[]; now: number }) {
  const intervals = useMemo(() => ledgerCloseIntervals(observed), [observed]);
  const fresh = useFreshRows(ledgers.map(ledger => String(ledger.sequence)));
  // Fixed columns for the figures; capacity takes the rest, so on a wide screen
  // the table reads as a chart of how full each ledger was.
  return <Table aria-label="Finalized ledger records" className="table-fixed">
    <TableHeader>
      <TableRow className="hover:bg-transparent">
        <TableHead className="w-[44%] pl-3 sm:w-40">Ledger</TableHead>
        <TableHead className="hidden text-right tabular-nums sm:table-cell sm:w-32">Transactions</TableHead>
        <TableHead className="hidden text-right tabular-nums md:table-cell md:w-28" title="Provider-reported operations applied; excludes failed transactions">Ops applied</TableHead>
        <TableHead className="md:pl-8" title="Transaction-set count divided by the reported ledger limit">Capacity</TableHead>
        <TableHead className="hidden text-right tabular-nums lg:table-cell lg:w-32">Close interval</TableHead>
        <TableHead className="w-10"><span className="sr-only">Preview</span></TableHead>
      </TableRow>
    </TableHeader>
    {ledgers.map(ledger => <LedgerRecord key={ledger.sequence} ledger={ledger} now={now}
      interval={intervals.get(ledger.sequence)} fresh={fresh.has(String(ledger.sequence))} />)}
  </Table>;
}

function LedgerRecord({ ledger, now, interval, fresh }: { ledger: Ledger; now: number; interval?: number; fresh: boolean }) {
  const [open, setOpen] = useState(false);
  const stats = ledgerWindowStats([ledger]), sequence = number(ledger.sequence);
  const failed = stats.failed;
  return <Collapsible asChild open={open} onOpenChange={setOpen}>
    <TableBody className="group/ledger border-b last:border-0">
      <TableRow data-slot="ledger-activity-row" data-ledger-sequence={ledger.sequence}
        className={cn("h-14 cursor-pointer group-data-[state=open]/ledger:bg-fill-quaternary", fresh && "row-fresh")}
        onClick={event => { if (!(event.target as Element).closest("a, button")) setOpen(value => !value); }}>
        <TableCell className="whitespace-normal pl-3">
          <div className="flex min-w-0 flex-col items-start gap-0.5">
            <span className="flex min-w-0 max-w-full items-baseline gap-2">
              <Link href={`/ledgers/${ledger.sequence}`} prefetch={false} title={ledger.hash}
                className="inline-flex min-h-6 items-center rounded-sm font-mono text-xs font-medium tabular-nums outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                data-slot="activity-ledger-sequence" aria-label={`Open ledger ${sequence}`}>{sequence}</Link>
              <time dateTime={ledger.closed_at} title={utcDateTime(ledger.closed_at)}
                className="truncate text-xs text-muted-foreground tabular-nums">{now > 0 ? relativeTime(ledger.closed_at, now) : "…"}</time>
            </span>
            <span className="max-w-full truncate text-xs text-muted-foreground sm:hidden">{stats.transactions !== null ? `${number(stats.transactions)} tx` : "Tx unavailable"}{failed ? <> · <span className="text-destructive">{number(failed)} failed</span></> : ""}</span>
          </div>
        </TableCell>
        <TableCell className="hidden text-right tabular-nums sm:table-cell">
          <div className="flex flex-col items-end gap-1 text-xs tabular-nums">
            <span className="font-mono" data-slot="activity-transaction-count">{stats.transactions !== null ? number(stats.transactions) : "—"}</span>
            <span className={failed ? "text-destructive" : "text-muted-foreground"}>{failed === null ? "Result unavailable" : failed ? `${number(failed)} failed` : stats.transactions ? "All successful" : "No transactions"}</span>
          </div>
        </TableCell>
        <TableCell className="hidden text-right font-mono text-xs tabular-nums md:table-cell" data-slot="activity-operation-count">{Number.isSafeInteger(ledger.operation_count) && ledger.operation_count >= 0 ? number(ledger.operation_count) : "—"}</TableCell>
        <TableCell className="md:pl-8"><LedgerCapacityBar ledger={ledger} /></TableCell>
        <TableCell className={cn("hidden text-right text-xs tabular-nums lg:table-cell", interval !== undefined && interval > 6.5 ? "font-medium text-ios-orange" : "text-muted-foreground")} title={interval !== undefined && interval > 6.5 ? "Slower than the 5 second target" : undefined}>{interval !== undefined ? `${interval.toFixed(2)}s` : "—"}</TableCell>
        <TableCell className="px-1">
          <CollapsibleTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label={`Preview ledger ${sequence}`}>
              <ChevronDown16Regular aria-hidden="true" className="transition-transform group-data-[state=open]/ledger:rotate-180" />
            </Button>
          </CollapsibleTrigger>
        </TableCell>
      </TableRow>
      <CollapsibleContent asChild>
        <TableRow className="hover:bg-transparent">
          <TableCell colSpan={6} className="whitespace-normal px-3 pt-1 pb-3">
            <LedgerDetails ledger={ledger} />
          </TableCell>
        </TableRow>
      </CollapsibleContent>
    </TableBody>
  </Collapsible>;
}
