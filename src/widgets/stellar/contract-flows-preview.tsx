"use client";

import { Money20Filled } from "@fluentui/react-icons";
import { PREVIEW_CONTRACT_FLOWS } from "@/lib/preview/contracts";
import { Widget, WidgetHeader } from "@/motion/widget";
import { HERO, PreviewPill, UNIT } from "./_parts";

const usd = (value: number) => "$" + (value >= 1e6 ? (value / 1e6).toFixed(2) + "M" : (value / 1e3).toFixed(0) + "K");
const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

/**
 * Stellar · extra-large · PREVIEW (R-CON-1). Value moved through a contract per
 * day: deposits above the line, withdrawals below, stacked by asset. Sample
 * data: Orion does not yet expose decoded token flows per contract.
 */
export function ContractFlowsPreviewWidget({ index }: { index?: number }) {
  const { assets, days } = PREVIEW_CONTRACT_FLOWS;
  const moved = { in: sum(days.map((day) => sum(day.in))), out: sum(days.map((day) => sum(day.out))) };
  const max = Math.max(...days.map((day) => Math.max(sum(day.in), sum(day.out))));
  return (
    <Widget size="xlarge" index={index} label="Value moved through the contract (preview, sample data)">
      <WidgetHeader icon={<Money20Filled />} tint="var(--ios-green)" title="Value moved" subtitle="Token flows in and out · sample data" extra={<PreviewPill requirement="R-CON-1" />} />
      <div className="mt-2.5 flex min-w-0 flex-wrap items-baseline gap-x-4 gap-y-1">
        <span className="flex items-baseline gap-1.5">
          <span className={HERO}>{usd(moved.in)}</span>
          <span className={UNIT}>in</span>
        </span>
        <span className="flex items-baseline gap-1.5">
          <span className="text-[20px] leading-none font-semibold tracking-tight text-secondary tabular">{usd(moved.out)}</span>
          <span className={UNIT}>out</span>
        </span>
        <ul className="ml-auto flex items-center gap-3 text-[11px] text-secondary" aria-label="Assets">
          {assets.map((asset) => (
            <li key={asset.code} className="flex items-center gap-1.5">
              <span className="size-1.5 rounded-full" style={{ background: asset.tint }} />
              {asset.code}
            </li>
          ))}
        </ul>
      </div>
      <div className="mt-3 flex min-h-0 flex-1 items-stretch gap-1 @max-[420px]:gap-0.5" aria-hidden>
        {days.map((day, at) => (
          <div key={at} className="flex min-w-0 flex-1 flex-col">
            <div className="flex min-h-0 flex-1 flex-col justify-end">
              <span className="flex w-full flex-col-reverse overflow-hidden rounded-t-[3px]" style={{ height: `${(sum(day.in) / max) * 100}%` }}>
                {day.in.map((value, i) => (
                  <span key={i} style={{ flex: value, background: assets[i].tint }} />
                ))}
              </span>
            </div>
            <div className="flex min-h-0 flex-1 flex-col justify-start border-t-[0.5px] border-split">
              <span className="flex w-full flex-col overflow-hidden rounded-b-[3px] opacity-45" style={{ height: `${(sum(day.out) / max) * 100}%` }}>
                {day.out.map((value, i) => (
                  <span key={i} style={{ flex: value, background: assets[i].tint }} />
                ))}
              </span>
            </div>
          </div>
        ))}
      </div>
      <p className="mt-2 line-clamp-2 text-[11px] leading-4 text-tertiary">Fourteen sample days. Deposits above the line, withdrawals below, valued in USD.</p>
    </Widget>
  );
}
