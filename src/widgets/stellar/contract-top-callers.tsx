"use client";

import { Trophy20Filled } from "@fluentui/react-icons";
import Link from "next/link";
import { AccountIdenticon } from "@/components/explorer/account-identicon";
import { useDirectory } from "@/hooks/use-directory";
import { useInvestigations } from "@/hooks/use-investigations";
import type { ContractCall } from "@/lib/contract-detail";
import { number, shorten } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/lib/utils";
import { Placeholder, Track } from "./_parts";
import { TIGHT_HIDE } from "./_contracts-parts";

const ROWS = 6;

/** Stellar · large. The accounts that submitted the most of the contract's newest retained calls, with each account's share of that sample. An account is a submitter, not necessarily a person. A row opens the account. */
export function ContractTopCallersWidget({ index, calls, loading, error }: { index?: number; calls: ContractCall[]; loading: boolean; error?: string }) {
  const personal = useInvestigations().labels,
    directory = useDirectory().index;
  const counts = new Map<string, number>();
  for (const call of calls) if (call.source_account) counts.set(call.source_account, (counts.get(call.source_account) ?? 0) + 1);
  const rows = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, ROWS);
  return (
    <Widget size="large" index={index} label="Top callers among the newest calls">
      <WidgetHeader icon={<Trophy20Filled />} tint="var(--ios-teal)" title="Top callers" subtitle={calls.length ? `${number(counts.size)} accounts in the newest ${number(calls.length)} calls` : "Newest retained calls"}
        extra={
          rows.length ? (
            <span className="inline-flex h-5 shrink-0 items-center rounded-full bg-fill-tertiary px-2 text-[11px] font-semibold whitespace-nowrap text-secondary tabular" title="Share of the sampled calls sent by the accounts listed">
              Top {rows.length} · {((rows.reduce((sum, [, count]) => sum + count, 0) / calls.length) * 100).toFixed(0)}%
            </span>
          ) : undefined
        }
      />
      {loading ? (
        <div className="mt-2 flex flex-1 flex-col justify-around">
          {Array.from({ length: ROWS }, (_, i) => (
            <Placeholder key={i} className={cn("h-7 w-full", i > 3 && TIGHT_HIDE)} />
          ))}
        </div>
      ) : rows.length ? (
        <ol className="mt-1.5 flex min-h-0 flex-1 flex-col">
          {rows.map(([account, count], i) => {
            const label = personal["account:" + account] || directory?.addresses.get(account)?.label;
            return (
              <li key={account} className={cn("flex min-h-0 max-h-[52px] flex-1 flex-col justify-center", i > 0 && "border-t-[0.5px] border-split", i > 3 && TIGHT_HIDE)}>
                <Link
                  href={"/accounts/" + account}
                  prefetch={false}
                  title={account}
                  className="-mx-2 flex h-full items-center gap-2.5 rounded-[10px] px-2 outline-none transition-colors duration-mid hover:bg-fill-quaternary focus-visible:ring-2 focus-visible:ring-ios-blue"
                >
                  <span className="w-3.5 shrink-0 text-center text-[11px] text-tertiary tabular">{i + 1}</span>
                  <AccountIdenticon id={account} size="sm" />
                  <span className={cn("min-w-0 flex-1 truncate text-[13px] font-semibold text-heading", !label && "font-mono text-[12px]")}>{label || shorten(account, 4)}</span>
                  <span className="hidden w-[30%] max-w-[120px] shrink-0 xs:block">
                    <Track share={count / calls.length} tint="var(--ios-teal)" index={index} order={i} className="h-1.5" />
                  </span>
                  <span className="w-9 shrink-0 text-right text-[13px] font-semibold text-heading tabular">{number(count)}</span>
                  <span className="w-9 shrink-0 text-right text-[11px] text-secondary tabular">{((count / calls.length) * 100).toFixed(count / calls.length < 0.1 ? 1 : 0)}%</span>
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
