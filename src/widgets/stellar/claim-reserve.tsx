"use client";

import { Wallet20Filled } from "@fluentui/react-icons";
import { Address } from "@/components/explorer/address";
import { stroopsToXlm } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { HERO, META, UNIT } from "./_parts";

/**
 * Stellar · small. The reserve a claimable balance locks: one base reserve per
 * claimant, at the base reserve of the latest ledger, paid by the sponsor.
 */
export function ClaimReserveWidget({ index, claimants, baseReserve, sponsor }: { index?: number; claimants: number; /** Base reserve in stroops from the latest ledger, when one is loaded. */ baseReserve: number | null; sponsor?: string | null }) {
  const known = baseReserve !== null && claimants > 0;
  return (
    <Widget size="small" index={index} label="Reserve held">
      <WidgetHeader icon={<Wallet20Filled />} tint="var(--ios-orange)" title="Reserve held" subtitle="Locked until claimed" />
      <div className="mt-2.5 flex min-w-0 items-baseline gap-1">
        <span className={`${HERO} tabular`}>{known ? stroopsToXlm(String(BigInt(baseReserve) * BigInt(claimants))).replace(/\.?0+$/, "") : "—"}</span>
        <span className={UNIT}>XLM</span>
      </div>
      <p className={META}>{known ? `${stroopsToXlm(String(baseReserve)).replace(/\.?0+$/, "")} XLM × ${claimants} ${claimants === 1 ? "claimant" : "claimants"}` : "Base reserve not loaded yet"}</p>
      <p className="mt-auto flex min-w-0 items-center gap-1.5 text-[11px] leading-[18px] text-tertiary">
        <span className="shrink-0">Paid by</span>
        <span className="min-w-0 truncate font-medium text-secondary">
          {sponsor ? <Address id={sponsor} chars={4} /> : "—"}
        </span>
      </p>
    </Widget>
  );
}
