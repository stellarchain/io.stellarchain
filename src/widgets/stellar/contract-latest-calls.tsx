"use client";

import { History20Filled } from "@fluentui/react-icons";
import Link from "next/link";
import { AccountIdenticon } from "@/components/explorer/account-identicon";
import type { ContractCall } from "@/lib/contract-detail";
import { relativeTime, shorten } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { OpenLink, Placeholder } from "./_parts";
import { TIGHT_HIDE } from "./_contracts-parts";

const ROWS = 6;

/** Stellar · large. The contract's newest calls: who submitted each, which function it invoked, whether it succeeded and how long ago. A row opens its transaction. */
export function ContractLatestCallsWidget({ index, id, calls, now, loading, error }: { index?: number; id: string; calls: ContractCall[]; now: number; loading: boolean; error?: string }) {
  const rows = calls.slice(0, ROWS);
  return (
    <Widget size="large" index={index} label="Latest calls">
      <WidgetHeader icon={<History20Filled />} tint="var(--ios-orange)" title="Latest calls" subtitle="Newest first" extra={<OpenLink href={"/contracts/" + id + "/activity"} label="Open all calls" />} />
      {loading ? (
        <div className="mt-2 flex flex-1 flex-col justify-around">
          {Array.from({ length: ROWS }, (_, i) => (
            <Placeholder key={i} className={cn("h-7 w-full", i > 3 && TIGHT_HIDE)} />
          ))}
        </div>
      ) : rows.length ? (
        <ol className="mt-1.5 flex min-h-0 flex-1 flex-col">
          {rows.map((call, i) => (
            <li key={call.id} className={cn("flex min-h-0 max-h-[52px] flex-1 flex-col justify-center", i > 0 && "border-t-[0.5px] border-split", i > 3 && TIGHT_HIDE)}>
              <Link
                href={"/transactions/" + call.transaction_hash}
                prefetch={false}
                title={`${call.source_account} invoked ${call.function_name}()`}
                className="-mx-2 flex h-full items-center gap-2.5 rounded-[10px] px-2 outline-none transition-colors duration-mid hover:bg-fill-quaternary focus-visible:ring-2 focus-visible:ring-ios-blue"
              >
                <AccountIdenticon id={call.source_account} size="sm" />
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="block truncate font-mono text-[12px] font-semibold text-ios-purple">
                    {call.function_name}
                    <span className="font-normal text-tertiary">()</span>
                  </span>
                  <span className="block truncate font-mono text-[10px] text-tertiary">{shorten(call.source_account, 4)}</span>
                </span>
                <span
                  className={cn("size-1.5 shrink-0 rounded-full", call.successful === true ? "bg-ios-green" : call.successful === false ? "bg-ios-red" : "bg-[var(--ant-color-text-quaternary)]")}
                  title={call.successful === true ? "Succeeded" : call.successful === false ? "Failed" : "Outcome unknown"}
                />
                <span className="sr-only">{call.successful === true ? "succeeded" : call.successful === false ? "failed" : "outcome unknown"}</span>
                <time dateTime={call.closed_at} className="w-14 shrink-0 text-right text-[11px] whitespace-nowrap text-secondary tabular">
                  {now > 0 ? relativeTime(call.closed_at, now) : ""}
                </time>
              </Link>
            </li>
          ))}
        </ol>
      ) : (
        <p className="m-auto max-w-[28ch] text-center text-[12px] leading-[17px] text-tertiary">{error ? "Recent calls are unavailable right now." : "No retained calls for this contract yet."}</p>
      )}
    </Widget>
  );
}
