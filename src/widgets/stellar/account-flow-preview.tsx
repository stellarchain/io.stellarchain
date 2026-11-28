"use client";

import { ArrowSwap20Filled } from "@fluentui/react-icons";
import { PREVIEW_ACCOUNT_FLOWS } from "@/lib/preview/accounts";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { PreviewPill } from "./_parts";

const compact = (value: number) => value.toLocaleString("en-US", { notation: "compact", maximumFractionDigits: 2 });

/**
 * Stellar · large · PREVIEW (R-ACC-1). What the account received and sent per
 * asset over a complete period, and the net. It sits beside the live "Payment
 * flow" widget, which can only weigh the payment records a page has loaded;
 * this is the same question answered for every payment in the period. Each
 * row's two bars compare the sides within that asset (assets are not
 * comparable in units). The figures are sample data until Orion aggregates
 * payments per account, asset and direction; see
 * docs/ORION-DATA-REQUIREMENTS.md.
 */
export function AccountFlowPreviewWidget({ index }: { index?: number }) {
  const rows = PREVIEW_ACCOUNT_FLOWS.assets.map((asset) => {
    const received = Number(asset.received),
      sent = Number(asset.sent),
      peak = Math.max(received, sent, 1);
    return { ...asset, received, sent, net: received - sent, in: (received / peak) * 100, out: (sent / peak) * 100 };
  });
  return (
    <Widget size="large" index={index} label="Net flow by asset, preview with sample data">
      <WidgetHeader icon={<ArrowSwap20Filled />} tint="var(--ios-mint)" title="Net flow by asset" subtitle={PREVIEW_ACCOUNT_FLOWS.period + " · every payment in the period"} extra={<PreviewPill requirement="R-ACC-1" />} />
      <div className="mt-3 flex items-center justify-between gap-3 text-[12px] leading-none">
        <span className="flex items-center gap-1.5 text-secondary">
          <span className="size-2 rounded-full bg-ios-blue" aria-hidden />
          Sent
        </span>
        <span className="text-[11px] text-tertiary">Net</span>
        <span className="flex items-center gap-1.5 text-secondary">
          Received
          <span className="size-2 rounded-full bg-ios-green" aria-hidden />
        </span>
      </div>
      <ul className="mt-2 flex min-h-0 flex-1 flex-col" aria-label="Sample flows by asset">
        {rows.map((row, i) => (
          <li key={row.code} className={cn("flex min-h-[44px] flex-1 flex-col justify-center gap-1.5", i > 0 && "border-t-[0.5px] border-split")}>
            <div className="flex items-baseline justify-between gap-2 text-[12px] leading-none tabular">
              <span className="w-[30%] truncate text-secondary" title={`${row.sentPayments} payments sent`}>
                {compact(row.sent)}
              </span>
              <span className="flex min-w-0 items-baseline gap-1.5">
                <span className="text-[13px] font-semibold text-heading">{row.code}</span>
                <span className={cn("font-semibold", row.net > 0 ? "text-ios-green" : row.net < 0 ? "text-ios-red" : "text-tertiary")}>
                  {row.net > 0 ? "+" : row.net < 0 ? "−" : "±"}
                  {compact(Math.abs(row.net))}
                </span>
              </span>
              <span className="w-[30%] truncate text-right text-secondary" title={`${row.receivedPayments} payments received`}>
                {compact(row.received)}
              </span>
            </div>
            {/* Sent grows left from the centre, received grows right. */}
            <div className="flex h-1.5 items-stretch gap-[3px]" aria-hidden>
              <span className="flex min-w-0 flex-1 justify-end overflow-hidden rounded-full bg-fill-secondary">
                <span className="h-full rounded-full bg-ios-blue" style={{ width: `${row.out}%` }} />
              </span>
              <span className="flex min-w-0 flex-1 overflow-hidden rounded-full bg-fill-secondary">
                <span className="h-full rounded-full bg-ios-green" style={{ width: `${row.in}%` }} />
              </span>
            </div>
          </li>
        ))}
      </ul>
    </Widget>
  );
}
