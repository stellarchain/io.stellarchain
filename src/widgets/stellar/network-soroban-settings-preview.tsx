"use client";

import { BracesVariable20Filled } from "@fluentui/react-icons";
import { groupDigits } from "@/lib/fee-market";
import { PREVIEW_SOROBAN_SETTINGS } from "@/lib/preview/network";
import { compact, number } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { PreviewPill } from "./_parts";

/**
 * Stellar · large, PREVIEW (R-NET-5). Soroban's network settings: for each
 * resource, what one transaction may use as a share of what one ledger may
 * hold, then the fee rates and the lifetime bounds of contract state. Sample
 * data until the settings are served.
 */
export function NetworkSorobanSettingsPreviewWidget({ index }: { index?: number }) {
  const { limits, rates, ttl } = PREVIEW_SOROBAN_SETTINGS;
  return (
    <Widget size="large" index={index} label="Soroban limits (preview, sample data)">
      <WidgetHeader icon={<BracesVariable20Filled />} tint="var(--ios-purple)" title="Soroban limits" subtitle="Transaction against ledger" extra={<PreviewPill requirement="R-NET-5" />} />
      <ul className="mt-2.5 flex min-h-0 flex-1 flex-col justify-between" aria-label="Sample resource limits">
        {limits.map((limit) => (
          <li key={limit.resource} className="flex min-w-0 flex-col gap-1">
            <span className="flex items-baseline justify-between gap-2 text-[11px] leading-4">
              <span className="min-w-0 truncate font-medium text-heading">{limit.resource}</span>
              <span className="shrink-0 text-tertiary tabular" title={`${number(limit.perTransaction)} per transaction, ${number(limit.perLedger)} per ledger`}>
                {compact(limit.perTransaction)} of {compact(limit.perLedger)}
              </span>
            </span>
            <span aria-hidden className="block h-1.5 overflow-hidden rounded-full bg-fill-tertiary">
              <span className="block h-full rounded-full bg-ios-purple" style={{ width: `${Math.min(100, (limit.perTransaction / limit.perLedger) * 100)}%` }} />
            </span>
          </li>
        ))}
      </ul>
      <dl className="mt-2.5 grid shrink-0 grid-cols-2 gap-x-4 gap-y-1.5 border-t-[0.5px] border-split pt-2 text-[11px] leading-4">
        {rates.map((rate) => (
          <div key={rate.label} className="min-w-0">
            <dt className="truncate text-tertiary">{rate.label}</dt>
            <dd className="truncate font-medium text-heading tabular">{groupDigits(rate.stroops)} stroops</dd>
          </div>
        ))}
        <div className="min-w-0">
          <dt className="truncate text-tertiary">Temporary state, least</dt>
          <dd className="truncate font-medium text-heading tabular">{number(ttl.temporaryMin)} ledgers</dd>
        </div>
        <div className="min-w-0">
          <dt className="truncate text-tertiary">Persistent state, least</dt>
          <dd className="truncate font-medium text-heading tabular">{number(ttl.persistentMin)} ledgers</dd>
        </div>
        <div className="min-w-0">
          <dt className="truncate text-tertiary">Any state, longest</dt>
          <dd className="truncate font-medium text-heading tabular">{number(ttl.max)} ledgers</dd>
        </div>
      </dl>
    </Widget>
  );
}
