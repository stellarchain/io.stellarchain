"use client";

import { ArrowSwap20Filled } from "@fluentui/react-icons";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { formatAccountBalance } from "@/lib/account-balances";
import type { AccountFlow } from "@/lib/account-flow";
import type { ArchiveCoverage } from "@/lib/archive-coverage";
import { counted, shorten } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { Placeholder } from "./_parts";

const ROWS = 3;
const AMOUNT = "break-all px-1 py-2 text-right font-mono tabular-nums";

/** Exact per-asset totals from the same bounded record window as Payment flow. */
export function AccountNetFlowWidget({ index, flow, tracing, coverage, error, olderUnavailable, hasMore, capped }: {
  index?: number;
  flow: AccountFlow | null;
  tracing: boolean;
  coverage: ArchiveCoverage["status"];
  error?: string;
  olderUnavailable: boolean;
  hasMore: boolean;
  capped: boolean;
}) {
  const [page, setPage] = useState(0);
  const assets = flow?.assets ?? [];
  const last = Math.max(0, Math.ceil(assets.length / ROWS) - 1);
  const current = Math.min(page, last);
  const excluded = flow ? flow.skipped.merges + flow.skipped.other : 0;
  return (
    <Widget size="large" index={index} label="Net flow by asset">
      <WidgetHeader
        icon={<ArrowSwap20Filled />}
        tint="var(--ios-mint)"
        title="Net flow by asset"
        subtitle={(tracing ? "Traced account" : "This account") + " · transfers with other addresses"}
      />
      {!flow ? error ? (
        <p className="my-auto text-center text-sm text-tertiary" role="status">Payment records unavailable.</p>
      ) : (
        <div className="my-auto grid gap-2" role="status" aria-label="Loading net flow">
          <Placeholder className="h-8 w-full" />
          <Placeholder className="h-8 w-full" />
        </div>
      ) : assets.length ? (
        <div className="mt-2">
          <table aria-label="Observed net flow by asset" className="w-full table-fixed text-[11px] leading-4">
            <thead className="text-tertiary">
              <tr>
                <th scope="col" className="py-1 text-left font-medium">Asset</th>
                <th scope="col" className="px-1 py-1 text-right font-medium">Received</th>
                <th scope="col" className="px-1 py-1 text-right font-medium">Sent</th>
                <th scope="col" className="px-1 py-1 text-right font-medium">Net</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-split border-t-[0.5px] border-split">
              {assets.slice(current * ROWS, (current + 1) * ROWS).map(asset => {
                const net = formatAccountBalance(asset.net);
                return (
                  <tr key={asset.asset}>
                    <th scope="row" className="py-2 text-left font-medium text-heading">
                      <Link
                        href={`/assets/${encodeURIComponent(asset.asset)}`}
                        prefetch={false}
                        title={asset.asset}
                        aria-label={asset.issuer ? `${asset.code} issued by ${asset.issuer}` : asset.code}
                        className="block min-w-0 rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span className="block truncate">{asset.code}</span>
                        {asset.issuer && <span aria-hidden className="block truncate font-mono text-[10px] text-tertiary">{shorten(asset.issuer, 4)}</span>}
                      </Link>
                    </th>
                    <td className={AMOUNT}>{formatAccountBalance(asset.received.total)}</td>
                    <td className={AMOUNT}>{formatAccountBalance(asset.sent.total)}</td>
                    <td className={`${AMOUNT} font-semibold text-heading`}>{net === "0" || net.startsWith("-") ? net : "+" + net}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {last > 0 && (
            <nav className="mt-1 flex items-center justify-between gap-1 text-[11px] text-tertiary" aria-label="Net flow asset pages">
              <Button type="button" variant="ghost" size="xs" disabled={current === 0} onClick={() => setPage(current - 1)}>Previous</Button>
              <span aria-live="polite">{current + 1} of {last + 1}</span>
              <Button type="button" variant="ghost" size="xs" disabled={current === last} onClick={() => setPage(current + 1)}>Next</Button>
            </nav>
          )}
        </div>
      ) : (
        <p className="my-auto text-center text-sm text-tertiary">No verified movements in the loaded payment records.</p>
      )}
      {flow && (
        <div className="mt-auto pt-2 text-[11px] leading-4 text-tertiary" role="status">
          <p>{counted(flow.loaded, "loaded payment record")} from Orion.</p>
          {coverage !== "complete" && <p>{coverage === "partial" ? "Partial archive coverage." : "Archive coverage unconfirmed."}</p>}
          {excluded > 0 && <p>{counted(excluded, "record")} without usable movement amounts.</p>}
          {error ? <p>Latest read failed. Showing the previous records.</p>
            : olderUnavailable ? <p>Older records could not be loaded.</p>
            : capped ? <p>Payment window limit reached.</p>
            : hasMore && <p>Older records are available in Payment flow.</p>}
        </div>
      )}
    </Widget>
  );
}
