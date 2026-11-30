"use client";

import { ArrowRepeatAll20Filled } from "@fluentui/react-icons";
import Link from "next/link";
import { useCallback, useState } from "react";
import { Button } from "@/components/ui/button";
import { cachedRead, useExplorerQuery } from "@/hooks/use-explorer-query";
import { useHistoryLoader } from "@/hooks/use-history-scope";
import type { ContractCall } from "@/lib/contract-detail";
import {
  contractRelationSample,
  contractRelations,
  parseTransactionInvocationTrace,
  traceMatchesContractCall,
  transactionInvocationTracePath,
} from "@/lib/contract-relations";
import { controlledHistoryRead, type HistoryReadControl } from "@/lib/history-control";
import { scopedExplorerPath } from "@/lib/network-epoch-client";
import { readFailure } from "@/lib/orion-error";
import { number, shorten } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { Placeholder } from "./_parts";

const ROWS = 4;
const directionLabel = { in: "Calls this contract", out: "Called by this contract", self: "Calls itself" };

export function ContractRelationsWidget({ index, id, calls, loading, error }: {
  index?: number;
  id: string;
  calls: readonly ContractCall[];
  loading: boolean;
  error?: string;
}) {
  const [snapshot, setSnapshot] = useState<{ id: string; calls: ContractCall[] } | null>(null);
  const sample = snapshot?.id === id ? snapshot.calls : null;
  if (!sample && calls.length) {
    const initial = contractRelationSample(id, calls);
    if (initial.length) setSnapshot({ id, calls: initial });
  }

  const key = sample ? `contract-relations:${id}` : null;
  const load = useCallback(async (control: HistoryReadControl, fresh: boolean) => {
    const traces = [];
    for (const call of sample ?? []) {
      const path = transactionInvocationTracePath(call.transaction_hash);
      const next = controlledHistoryRead(control, () => cachedRead(path, fresh, raw => {
        const trace = parseTransactionInvocationTrace(raw, call.transaction_hash);
        if (!traceMatchesContractCall(trace, call)) throw Error("Trace evidence does not match the recorded call.");
        return trace;
      }));
      try {
        traces.push(await next(path));
      } catch (cause) {
        control.signal?.throwIfAborted();
        if (readFailure(cause).status === 429) throw cause;
      }
    }
    return contractRelations(id, sample ?? [], traces);
  }, [id, sample]);
  const loader = useHistoryLoader(key, load);
  const read = useExplorerQuery(key, loader, { refreshInterval: 0 });
  const edges = read.data?.edges ?? [];
  const rows = edges.slice(0, ROWS);
  const verified = read.data?.verified;
  const pending = (loading && !sample) || read.loading;
  const hasGaps = verified !== undefined && !!sample && verified < sample.length;
  const needsRetry = hasGaps || !!read.error;
  const ledgers = sample?.map(call => call.ledger_sequence) ?? [];
  const first = Math.min(...ledgers), last = Math.max(...ledgers);
  const ledgerScope = first === last ? `Ledger ${number(first)}` : `Ledgers ${number(first)}–${number(last)}`;

  return (
    <Widget size="large" index={index} label="Contract relations from sampled Orion traces">
      <WidgetHeader icon={<ArrowRepeatAll20Filled />} tint="var(--ios-pink)" title="Contract relations" subtitle="Recent Orion execution traces" />
      {pending ? (
        <div className="m-auto w-full" role="status" aria-label="Loading sampled contract relations">
          <Placeholder className="h-7 w-full" />
        </div>
      ) : rows.length ? (
        <ol className="mt-1.5 flex min-h-0 flex-1 flex-col">
          {rows.map(row => {
            const example = row.evidence[0];
            return (
              <li key={`${row.direction}:${row.peer}`} className="flex min-h-0 max-h-14 flex-1 items-center gap-2 border-split first:border-0 border-t-[0.5px]">
                <div className="min-w-0 flex-1">
                  <Link href={`/contracts/${row.peer}`} prefetch={false} title={row.peer} className="block truncate rounded-sm font-mono text-xs font-semibold text-heading outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ios-blue">
                    {shorten(row.peer, 6)}
                  </Link>
                  <span className="block truncate text-[11px] text-tertiary">{directionLabel[row.direction]}</span>
                </div>
                <a href={scopedExplorerPath(`/api/horizon${transactionInvocationTracePath(example.hash)}`)} target="_blank" rel="noopener" title={`Transaction ${example.hash} · tree order ${example.order}`} className="shrink-0 rounded-sm text-[11px] text-ios-blue outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ios-blue">
                  Trace {example.path}
                </a>
                <span className="w-12 shrink-0 text-right text-xs font-semibold text-heading tabular">{number(row.calls)} {row.calls === 1 ? "call" : "calls"}</span>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="m-auto max-w-[30ch] text-center text-xs text-tertiary">
          {read.error || (hasGaps && verified === 0)
            ? "Execution traces unavailable for this sample."
            : verified
              ? "No direct relations observed in the verified traces."
              : error ? "Recent calls unavailable." : "No recent retained transactions to sample."}
        </p>
      )}
      {!pending && sample && (
        <div className="mt-auto border-t-[0.5px] border-split pt-2 text-[11px] text-tertiary" aria-live="polite">
          <p>{verified === undefined ? ledgerScope : `${number(verified)} of ${number(sample.length)} traces verified · ${ledgerScope}`}</p>
          {verified !== undefined && (
            <p>{edges.length > ROWS ? `Showing ${ROWS} of ${number(edges.length)} observed relations.` : "Sampled calls only."} {hasGaps && "Some traces were unavailable."}</p>
          )}
          {needsRetry && !read.rateLimited && (
            <Button variant="ghost" size="sm" onClick={read.retry} disabled={read.refreshing}>Retry traces</Button>
          )}
        </div>
      )}
    </Widget>
  );
}
