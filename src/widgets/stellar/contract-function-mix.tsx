"use client";

import { MathFormula20Filled } from "@fluentui/react-icons";
import Link from "next/link";
import type { ContractCall } from "@/lib/contract-detail";
import { number, relativeTime } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/lib/utils";
import { OpenLink, Placeholder, Track } from "./_parts";
import { successTone, TIGHT_HIDE } from "./_contracts-parts";

const ROWS = 6;
const TINTS = ["var(--ios-indigo)", "var(--ios-teal)", "var(--ios-orange)"];
/** The time a sample of calls covers, in words. */
const duration = (ms: number) => (ms < 60000 ? Math.max(1, Math.round(ms / 1000)) + "s" : ms < 3600000 ? Math.round(ms / 60000) + "m" : ms < 86400000 ? (ms / 3600000).toFixed(1) + "h" : Math.round(ms / 86400000) + "d");

/** Stellar · large. Which functions the contract's newest retained calls invoke: each function's share of the sample, its count and how often it succeeded. A row opens the Calls section filtered to that function. */
export function ContractFunctionMixWidget({ index, id, calls, now, loading, error }: { index?: number; id: string; calls: ContractCall[]; now: number; loading: boolean; error?: string }) {
  const groups = new Map<string, { count: number; ok: number; known: number; callers: Set<string>; latest: string }>();
  for (const call of calls) {
    // Calls arrive newest first, so the first one seen is the function's latest.
    const group = groups.get(call.function_name) ?? { count: 0, ok: 0, known: 0, callers: new Set<string>(), latest: call.closed_at };
    group.count++;
    if (call.source_account) group.callers.add(call.source_account);
    if (call.successful !== undefined) group.known++;
    if (call.successful === true) group.ok++;
    groups.set(call.function_name, group);
  }
  const rows = [...groups].sort((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0])).slice(0, ROWS);
  const times = calls.map((call) => Date.parse(call.closed_at)).filter(Number.isFinite);
  const span = times.length > 1 ? duration(Math.max(...times) - Math.min(...times)) : null;
  return (
    <Widget size="large" index={index} label="Function mix of the newest calls">
      <WidgetHeader
        icon={<MathFormula20Filled />}
        tint="var(--ios-indigo)"
        title="Function mix"
        subtitle={calls.length ? `Newest ${number(calls.length)} retained calls` : "Newest retained calls"}
        extra={<OpenLink href={"/contracts/" + id + "/activity"} label="Open calls" />}
      />
      {loading ? (
        <div className="mt-2 flex flex-1 flex-col justify-around">
          {Array.from({ length: ROWS }, (_, i) => (
            <Placeholder key={i} className={cn("h-7 w-full", i > 3 && TIGHT_HIDE)} />
          ))}
        </div>
      ) : rows.length && rows.length <= 3 ? (
        // A contract with a few functions has room to say more: each function's
        // share, then the sample itself, call by call.
        <div className="mt-1.5 flex min-h-0 flex-1 flex-col">
          <ol className="flex flex-col">
            {rows.map(([name, group], i) => {
              const rate = group.known ? (group.ok / group.known) * 100 : null;
              const share = group.count / calls.length;
              return (
                <li key={name} className={cn(i > 0 && "border-t-[0.5px] border-split")}>
                  <Link
                    href={"/contracts/" + id + "/activity?fn=" + encodeURIComponent(name)}
                    prefetch={false}
                    title={`${name}(): ${number(group.count)} of the newest ${number(calls.length)} calls`}
                    className="-mx-2 flex flex-col gap-1.5 rounded-[10px] px-2 py-2 outline-none transition-colors duration-mid hover:bg-fill-quaternary focus-visible:ring-2 focus-visible:ring-ios-blue"
                  >
                    <span className="flex items-baseline gap-2">
                      <span className="size-2 shrink-0 self-center rounded-full" style={{ background: TINTS[i] }} />
                      <span className="min-w-0 flex-1 truncate font-mono text-[13px] font-semibold text-ios-purple">
                        {name}
                        <span className="font-normal text-tertiary">()</span>
                      </span>
                      <span className="shrink-0 text-[20px] leading-none font-semibold tracking-tight text-heading tabular">{(share * 100).toFixed(share < 0.1 ? 1 : 0)}%</span>
                    </span>
                    <Track share={share} tint={TINTS[i]} index={index} order={i} className="h-1.5" />
                    <span className="flex min-w-0 items-center gap-2 text-[11px] leading-4 text-secondary tabular">
                      <span className="truncate">
                        {number(group.count)} calls · {number(group.callers.size)} {group.callers.size === 1 ? "account" : "accounts"}
                        {now > 0 && <span className={TIGHT_HIDE}> · {relativeTime(group.latest, now)}</span>}
                      </span>
                      <span className={cn("ml-auto inline-flex h-5 shrink-0 items-center rounded-full px-1.5 font-semibold", successTone(rate))} title={rate === null ? "Outcome unknown" : `${rate.toFixed(1)}% of these calls succeeded`}>
                        {rate === null ? "—" : rate >= 99.95 ? "100% ok" : rate.toFixed(rate < 10 ? 1 : 0) + "% ok"}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ol>
          <div className={cn("mt-3 flex min-h-0 flex-1 flex-col justify-end gap-1.5 border-t-[0.5px] border-split pt-3", rows.length === 3 && TIGHT_HIDE)}>
            <div className="flex max-h-[132px] min-h-9 flex-1 items-stretch gap-px" role="img" aria-label={`The newest ${number(calls.length)} calls in order, coloured by function; failed calls in red`}>
              {[...calls].reverse().map((call) => (
                <span
                  key={call.id}
                  className="min-w-0 flex-1 rounded-[1.5px]"
                  style={{ background: call.successful === false ? "var(--ios-red)" : TINTS[Math.max(0, rows.findIndex(([name]) => name === call.function_name))], opacity: call.successful === undefined ? 0.4 : 1 }}
                />
              ))}
            </div>
            <div className="flex justify-between text-[10px] leading-4 text-tertiary tabular">
              <span>Oldest in sample</span>
              <span>{span ? `${span} of calls` : "Call by call"}</span>
              <span>Newest</span>
            </div>
          </div>
        </div>
      ) : rows.length ? (
        <ol className="mt-1.5 flex min-h-0 flex-1 flex-col">
          {rows.map(([name, group], i) => {
            const rate = group.known ? (group.ok / group.known) * 100 : null;
            return (
              <li key={name} className={cn("flex min-h-0 max-h-[52px] flex-1 flex-col justify-center", i > 0 && "border-t-[0.5px] border-split", i > 3 && TIGHT_HIDE)}>
                <Link
                  href={"/contracts/" + id + "/activity?fn=" + encodeURIComponent(name)}
                  prefetch={false}
                  title={`${name}(): ${number(group.count)} of the newest ${number(calls.length)} calls`}
                  className="-mx-2 flex h-full items-center gap-2.5 rounded-[10px] px-2 outline-none transition-colors duration-mid hover:bg-fill-quaternary focus-visible:ring-2 focus-visible:ring-ios-blue"
                >
                  <span className="min-w-0 flex-1 truncate font-mono text-[12px] font-semibold text-ios-purple">
                    {name}
                    <span className="font-normal text-tertiary">()</span>
                  </span>
                  <span className="hidden w-[30%] max-w-[120px] shrink-0 xs:block">
                    <Track share={group.count / calls.length} tint="var(--ios-indigo)" index={index} order={i} className="h-1.5" />
                  </span>
                  <span className="w-9 shrink-0 text-right text-[13px] font-semibold text-heading tabular">{number(group.count)}</span>
                  <span className={cn("inline-flex h-5 w-[46px] shrink-0 items-center justify-center rounded-full text-[11px] font-semibold tabular", successTone(rate))} title={rate === null ? "Outcome unknown" : `${rate.toFixed(1)}% of these calls succeeded`}>
                    {rate === null ? "—" : rate >= 99.95 ? "100%" : rate.toFixed(rate < 10 ? 1 : 0) + "%"}
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="m-auto max-w-[28ch] text-center text-[12px] leading-[17px] text-tertiary">{error ? "Recent calls are unavailable right now." : "No retained calls for this contract yet."}</p>
      )}
    </Widget>
  );
}
