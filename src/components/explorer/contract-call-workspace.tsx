"use client";
import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowClockwise16Regular, ArrowRight16Regular, Dismiss16Regular } from "@fluentui/react-icons";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useInfiniteExplorerRead } from "@/hooks/use-infinite-explorer-read";
import { cachedRead } from "@/hooks/use-explorer-query";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import {
  contractCallsPath,
  contractCallSummary,
  contractCallTimeline,
  parseContractInvocationPage,
  type ContractDetail,
  type ContractCallCollection,
} from "@/lib/contract-detail";
import { number } from "@/lib/stellar-model";
import { useAccountQuery } from "./account-query";
import { InfiniteScroll } from "./infinite-scroll";
import { RecordEmpty, RecordFeed, RecordStatus } from "./record-feed";
import {
  ListToolbar,
  ResultField,
  SelectField,
  TabFilters,
  TabSearch,
  ViewMenu,
  useListQuery,
} from "./list-toolbar";
import { CopyButton } from "./entity-controls";
import {
  ContractAddress,
  ContractValue,
  ContractJson,
} from "./contract-detail-ui";
import { OperationActivityRow } from "./operation-activity-row";
import { Accordion } from "@/components/ui/accordion";
import { useStellar } from "./stellar-provider";
import { ContractCallFunctionsWidget } from "@/widgets/stellar/contract-call-functions";
import { ContractCallSubmittersWidget } from "@/widgets/stellar/contract-call-submitters";
import { ContractCallsWidget } from "@/widgets/stellar/contract-calls";
import { ContractObservedWidget } from "@/widgets/stellar/contract-observed";
import { ContractSuccessWidget } from "@/widgets/stellar/contract-success";
import { StatusPill } from "@/widgets/stellar/_parts";

const clock = (n: number) =>
  new Date(n).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZone: "UTC",
  });

/** Observed calls for a contract; pass `enabled = false` to skip the read. */
export function useContractCalls(id: string, enabled = true) {
  const { params } = useAccountQuery();
  const fn = params.get("fn") ?? "",
    result = params.get("result") ?? "all",
    query = useDebouncedValue(params.get("call_query") ?? "");
  const path = enabled ? contractCallsPath(id, { fn, result, query }) : null;
  const readPage = useCallback((path: string, fresh = false) =>
    cachedRead(path, fresh, value => parseContractInvocationPage(value, path)), []);
  const read = useInfiniteExplorerRead<ContractCallCollection>(path, {
    read: readPage,
    stream: true,
    keepLiveTail: true,
    orderingValue(record) {
      const call = record as { contract_id?: unknown; id?: unknown } | null;
      return call?.contract_id === id ? call.id : undefined;
    },
  });
  const summary = useMemo(
    () => contractCallSummary(read.data?._embedded.records ?? [], id),
    [read.data, id],
  );
  const timeline = useMemo(
    () => contractCallTimeline(summary.calls, id),
    [summary.calls, id],
  );
  return { read, summary, timeline };
}
export type ContractCallsRead = ReturnType<typeof useContractCalls>;
/** The loaded calls as a board: the interval chart, then what the loaded calls contain. */
export function ContractObservedChart({
  calls,
  id,
}: {
  calls: ContractCallsRead;
  id: string;
}) {
  const { summary } = calls;
  return (
    <div className="shelf-grid">
      <div className="bento">
        <ContractObservedWidget
          index={0}
          id={id}
          timeline={calls.timeline}
          counts={{ total: summary.calls.length, failed: summary.failed, unknown: summary.unknown }}
          loading={calls.read.loading}
          unavailable={Boolean(calls.read.error)}
        />
        <ContractCallsWidget
          index={1}
          calls={calls.read.error && !summary.calls.length ? null : summary.calls.length}
          failed={summary.unknown ? null : summary.failed}
          period="Loaded"
          note="Retained calls, newest first"
        />
        <ContractSuccessWidget
          index={2}
          rate={summary.successRate}
          loading={calls.read.loading && !summary.calls.length}
          subtitle="Loaded calls"
          note={
            !summary.calls.length
              ? "No loaded calls"
              : summary.unknown
                ? number(summary.unknown) + " with unknown outcome"
                : number(summary.failed) + " failed"
          }
        />
        <ContractCallFunctionsWidget index={3} calls={summary.calls} />
        <ContractCallSubmittersWidget index={4} calls={summary.calls} callers={summary.callers} />
      </div>
    </div>
  );
}
const validFunction = (fn: string) => /^[A-Za-z0-9_]{1,32}$/.test(fn);
/**
 * Tab-row toolbar for the Calls view. Function, result and search
 * (`fn`, `result`, `call_query`) are server filters; the chart's `minute`
 * applies to loaded calls.
 */
export function ContractCallTools({
  contract,
  calls,
}: {
  contract: ContractDetail;
  calls: ContractCallsRead;
}) {
  const { params, change } = useListQuery();
  const fn = params.get("fn") ?? "",
    result = params.get("result") ?? "",
    minute = params.get("minute");
  const functions = Array.isArray(contract.functions) ? contract.functions : [];
  const fnOptions: [string, string][] = [
    ["all", "All functions"],
    ...(validFunction(fn) && !functions.some((f) => f.name === fn)
      ? [[fn, fn + "()"] as [string, string]]
      : []),
    ...functions.map((f): [string, string] => [f.name, f.name + "()"]),
  ];
  return (
    <ListToolbar>
      <TabSearch
        param="call_query"
        noun="calls"
        value={params.get("call_query") ?? ""}
        change={change}
      />
      <TabFilters
        noun="calls"
        title="Call filters"
        active={
          [
            validFunction(fn),
            result === "success" || result === "failed",
            minute,
          ].filter(Boolean).length
        }
        onReset={() =>
          change({ fn: null, result: null, minute: null, call_query: null })
        }
        note="Search matches function, account and transaction hash across all retained calls. The selected chart interval applies to loaded calls."
      >
        <SelectField
          id="contract-call-function"
          label="Function"
          value={validFunction(fn) ? fn : "all"}
          onChange={(v) => change({ fn: v === "all" ? null : v, minute: null })}
          options={fnOptions}
        />
        <ResultField
          id="contract-call-result"
          value={result === "success" || result === "failed" ? result : "all"}
          onChange={(v) =>
            change({ result: v === "all" ? null : v, minute: null })
          }
        />
      </TabFilters>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Refresh observed calls"
        title="Refresh"
        disabled={calls.read.refreshing}
        onClick={() => {
          change({ minute: null });
          calls.read.retry();
        }}
      >
        <ArrowClockwise16Regular />
      </Button>
      <ViewMenu saveTitle="Contract call investigation" label="Tab actions" />
    </ListToolbar>
  );
}
const CALLS_PER_REVEAL = 20;

export function ContractCalls({
  contract,
  id,
  calls,
}: {
  contract: ContractDetail;
  id: string;
  calls: ContractCallsRead;
}) {
  const { now } = useStellar();
  const { params, change } = useListQuery();
  const fn = params.get("fn") ?? "all",
    result = ["success", "failed"].includes(params.get("result") ?? "")
      ? params.get("result")!
      : "all",
    query = (params.get("call_query") ?? "").trim().toLowerCase();
  const minute = Number(params.get("minute") ?? NaN);
  const { continuationKey, continuationPageCount } = calls.read;
  const [open, setOpen] = useState<string | null>(null),
    [reveal, setReveal] = useState({ key: continuationKey, size: CALLS_PER_REVEAL });
  const size = reveal.key === continuationKey ? reveal.size : CALLS_PER_REVEAL;
  if (reveal.key !== continuationKey) setReveal({ key: continuationKey, size });
  const functions = Array.isArray(contract.functions) ? contract.functions : [];
  const step =
    calls.timeline.length > 1
      ? calls.timeline[1].time - calls.timeline[0].time
      : 5000;
  const filtered = Number.isFinite(minute)
    ? calls.summary.calls.filter((c) => {
        const time = Date.parse(c.closed_at);
        return time >= minute && time < minute + step;
      })
    : calls.summary.calls;
  const rows = filtered.slice(0, size);
  const filteredView =
    fn !== "all" || result !== "all" || !!query || Number.isFinite(minute);
  const more = async () => {
    if (size >= filtered.length) await calls.read.loadMore();
    setReveal(current => current.key === continuationKey
      ? { key: continuationKey, size: Math.max(current.size, size + CALLS_PER_REVEAL) }
      : current);
  };
  return (
    <div id="contract-calls" className="min-w-0 scroll-mt-32">
      <RecordFeed
        label="Calls"
        notice={
          <>
            <RecordStatus
              label="calls"
              error={calls.read.error}
              retry={calls.read.retry}
              stale={calls.read.stale}
            />
            {Number.isFinite(minute) && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Badge variant="secondary">
                  {clock(minute)} UTC · selected interval
                </Badge>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Clear selected interval"
                  onClick={() => change({ minute: null })}
                >
                  <Dismiss16Regular />
                </Button>
              </div>
            )}
          </>
        }
        busy={calls.read.loading || calls.read.loadingMore}
        loading={calls.read.loading}
        loadingLabel="Loading calls"
        count={rows.length}
        empty={
          calls.read.error ? undefined : (
            <RecordEmpty
              filtered={filteredView}
              title={
                filteredView
                  ? "No matching observed calls"
                  : "No observed calls"
              }
              description={
                filteredView
                  ? "Change the search, function or outcome, or clear the selected interval."
                  : "No calls were observed in the retained history."
              }
              action={
                filteredView && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      change({
                        fn: null,
                        result: null,
                        minute: null,
                        call_query: null,
                      })
                    }
                  >
                    Clear filters
                  </Button>
                )
              }
            />
          )
        }
        summary={`${number(filtered.length)} loaded calls · newest first`}
        more={
          !calls.read.loading &&
          filtered.length > 0 &&
          !Number.isFinite(minute) && (
            <InfiniteScroll
              key={continuationKey}
              label="calls"
              count={rows.length}
              completedPages={continuationPageCount}
              hasMore={size < filtered.length || calls.read.hasMore}
              loading={calls.read.loadingMore}
              error={calls.read.loadError}
              rateLimited={calls.read.loadRateLimited}
              onLoadMore={more}
            />
          )
        }
        note={
          <span className="inline-flex flex-wrap items-center justify-center gap-x-2">
            Retained history only; older calls are not inferred.
            <Button variant="subtle-link" size="xs" asChild>
              <Link href={"/contracts/" + id + "/transactions"}>
                Related transactions
                <ArrowRight16Regular data-icon="inline-end" />
              </Link>
            </Button>
          </span>
        }
      >
        <Accordion
          type="single"
          collapsible
          value={open ?? ""}
          onValueChange={(value) => setOpen(value || null)}
          aria-label="Contract calls"
        >
          {rows.map((call) => {
            const schema = functions.find((f) => f.name === call.function_name);
            const verb =
              call.successful === false
                ? "attempted to invoke"
                : call.successful === true
                  ? "invoked"
                  : "recorded invocation of";
            return (
              <OperationActivityRow
                key={call.id}
                now={now}
                op={{
                  id: call.id,
                  type: "invoke_host_function",
                  source_account: call.source_account,
                  transaction_hash: call.transaction_hash,
                  transaction_successful: call.successful,
                  created_at: call.closed_at,
                }}
                summary={{
                  description:
                    call.source_account +
                    " " +
                    verb +
                    " " +
                    call.function_name +
                    "() on " +
                    call.contract_id,
                  parts: [
                    {
                      kind: "entity",
                      entity: "account",
                      id: call.source_account,
                    },
                    { kind: "text", text: verb },
                    {
                      kind: "function",
                      text: (call.function_name || "Unknown function") + "()",
                    },
                    { kind: "text", text: "on" },
                    {
                      kind: "entity",
                      entity: "contract",
                      id: call.contract_id,
                    },
                  ],
                }}
                details={
                  <section
                    aria-label="Call inspector"
                    className="flex min-w-0 flex-col gap-3 px-4 py-4"
                  >
                    {/* The result panel: what ran, how it ended, where it was recorded. */}
                    <div className="flex min-w-0 flex-col gap-3 rounded-xl bg-fill-tertiary p-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex min-w-0 flex-col gap-1">
                          <h3 className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-medium text-heading">
                            <code className="min-w-0 font-mono break-all" style={{ color: "var(--ios-purple)" }}>
                              {call.function_name}()
                            </code>
                            <StatusPill tone={call.successful === true ? "green" : call.successful === false ? "red" : "neutral"}>
                              {call.successful === true
                                ? "Executed successfully"
                                : call.successful === false
                                  ? "Execution failed"
                                  : "Outcome unavailable"}
                            </StatusPill>
                          </h3>
                          <p className="text-xs text-tertiary">
                            Parameters below come from this recorded invocation.
                          </p>
                        </div>
                        <CopyButton
                          value={call.id}
                          label="Copy operation ID"
                          iconOnly
                        />
                      </div>
                      <dl className="grid min-w-0 gap-x-4 gap-y-2 border-t-[0.5px] border-split pt-3 text-xs sm:grid-cols-3">
                        <div className="flex min-w-0 flex-col gap-1">
                          <dt className="text-[11px] text-tertiary">Submitted by</dt>
                          <dd>
                            <ContractAddress id={call.source_account} />
                          </dd>
                        </div>
                        <div className="flex flex-col gap-1">
                          <dt className="text-[11px] text-tertiary">Ledger</dt>
                          <dd>
                            <Link
                              className="inline-flex min-h-6 items-center font-mono text-primary hover:underline"
                              href={"/ledgers/" + call.ledger_sequence}
                            >
                              #{number(call.ledger_sequence)}
                            </Link>
                          </dd>
                        </div>
                        <div className="flex flex-col gap-1">
                          <dt className="text-[11px] text-tertiary">Recorded at</dt>
                          <dd className="tabular text-heading">
                            {Number.isFinite(Date.parse(call.closed_at))
                              ? new Date(call.closed_at).toLocaleString("en-GB", {
                                  timeZone: "UTC",
                                }) + " UTC"
                              : "Unavailable"}
                          </dd>
                        </div>
                      </dl>
                    </div>
                    {/* One tile per argument, named and typed from the interface when it declares them. */}
                    <ul aria-label="Call arguments" className="grid min-w-0 gap-2 sm:grid-cols-2 xl:grid-cols-3">
                      {call.parameters?.map((value, index) => (
                        <li
                          key={index}
                          className="flex min-w-0 flex-col gap-1.5 rounded-xl bg-fill-tertiary px-3 py-2.5"
                        >
                          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                            <code className="min-w-0 truncate text-xs font-medium text-heading">
                              {schema?.args?.[index]?.name ??
                                "argument " + (index + 1)}
                            </code>
                            {schema?.args?.[index]?.type && (
                              <span className="max-w-full truncate rounded-full bg-ios-teal/15 px-2 py-0.5 font-mono text-[10px] text-ios-teal">
                                {schema.args[index].type}
                              </span>
                            )}
                          </div>
                          <div className="min-w-0 text-xs">
                            <ContractValue value={value} jsonName={schema?.args?.[index]?.name ?? `Argument ${index + 1}`} />
                          </div>
                        </li>
                      ))}
                      {!call.parameters?.length && (
                        <li className="rounded-xl bg-fill-tertiary px-3 py-2.5 text-xs text-tertiary sm:col-span-2 xl:col-span-3">
                          No decoded parameters returned.
                        </li>
                      )}
                    </ul>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button variant="outline" size="sm" asChild>
                        <Link href={"/transactions/" + call.transaction_hash}>
                          Inspect transaction
                          <ArrowRight16Regular data-icon="inline-end" />
                        </Link>
                      </Button>
                      <Button variant="outline" size="sm" asChild>
                        <Link href={"/operations/" + call.id}>
                          Operation details
                          <ArrowRight16Regular data-icon="inline-end" />
                        </Link>
                      </Button>
                      <ContractJson value={call} title="Invocation record" />
                    </div>
                  </section>
                }
              />
            );
          })}
        </Accordion>
      </RecordFeed>
    </div>
  );
}
