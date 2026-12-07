"use client";

import { LockClosed20Filled } from "@fluentui/react-icons";
import { useState } from "react";
import { formatAccountBalance } from "@/lib/account-balances";
import { number } from "@/lib/stellar-model";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { LegendRow, PLAIN_HERO_ROW, REST, SegmentBar, type Segment } from "./_accounts-parts";
import { HERO, META, UNIT } from "./_parts";

/** Stellar · medium. The XLM the network holds as the account's minimum reserve, and the ledger entries that add up to it. Hover a part or a row to isolate it. */
export function AccountReserveWidget({
  index,
  subentries,
  sponsoring,
  sponsored,
  reserve,
  className,
}: {
  index?: number;
  subentries: number;
  /** Entries this account pays for on behalf of others; absent when the response did not carry the count. */
  sponsoring?: number | null;
  sponsored?: number | null;
  /** Minimum reserve in XLM; null while the base reserve or a sponsorship count is unknown. */
  reserve: string | null;
  className?: string;
}) {
  const [focus, setFocus] = useState<string | null>(null);
  // An unreported sponsorship count is unknown, not zero, and the entry total with it.
  const counted = sponsoring != null && sponsored != null;
  const entries = counted ? 2 + subentries + sponsoring - sponsored : null;
  const segments: (Segment & { unreported?: boolean })[] = [
    { key: "base", label: "Account itself", value: 2, color: "var(--ios-blue)" },
    { key: "subentries", label: "Subentries", value: subentries, color: "var(--ios-teal)" },
    { key: "sponsoring", label: "Sponsoring others", value: sponsoring ?? 0, unreported: sponsoring == null, color: "var(--ios-orange)" },
  ];
  const amount = reserve !== null && /^\d+(\.\d+)?$/.test(reserve) ? Number(reserve) : null;
  return (
    <Widget size="medium" index={index} label="Minimum reserve" className={className}>
      <WidgetHeader icon={<LockClosed20Filled />} tint="var(--ios-orange)" title="Minimum reserve" subtitle="XLM the account cannot spend" />
      <div className="flex min-h-0 flex-1 gap-5">
        <div className="flex min-w-0 flex-1 flex-col">
          <div className={amount === null ? PLAIN_HERO_ROW : "mt-2.5 flex items-baseline gap-1"} title={reserve !== null ? formatAccountBalance(reserve) + " XLM minimum reserve" : undefined}>
            {amount === null ? <span className={HERO}>—</span> : <AnimatedNumber value={amount} format={{ maximumFractionDigits: 2 }} className={HERO} />}
            <span className={UNIT}>XLM</span>
          </div>
          <p className={META}>{entries === null ? "Sponsorship counts not reported" : amount === null ? "Base reserve unavailable" : `${number(entries)} ${entries === 1 ? "entry" : "entries"} × base reserve`}</p>
          {/* What one more trustline, offer, signer or data entry would lock. */}
          {amount !== null && entries !== null && entries > 0 && <p className={META}>{(amount / entries).toLocaleString("en-US", { maximumFractionDigits: 7 })} XLM per entry</p>}
          <SegmentBar segments={segments.filter((segment) => segment.value > 0)} index={index} focus={focus} onFocus={setFocus} className="mt-auto" />
        </div>
        <ul className="flex w-[46%] min-w-0 flex-col justify-end" aria-label="Reserve entries">
          {segments.map((segment, i) => (
            <LegendRow key={segment.key} first={i === 0} color={segment.color} label={segment.label} value={segment.unreported ? "—" : number(segment.value)} dim={!!focus && focus !== segment.key} onFocus={(on) => setFocus(on ? segment.key : null)} />
          ))}
          {/* Entries another account pays for come off the count. */}
          <LegendRow color={REST} label="Paid by sponsors" value={sponsored == null ? "—" : sponsored > 0 ? "−" + number(sponsored) : "0"} dim={!!focus} />
        </ul>
      </div>
    </Widget>
  );
}
