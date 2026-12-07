"use client";

import { PersonKey20Filled } from "@fluentui/react-icons";
import { Address, isAddress } from "@/components/explorer/address";
import { shorten } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/lib/utils";
import { Track } from "./_parts";

/** Stellar · medium. The account's heaviest signers. Each bar is the key's weight towards the high threshold: a full bar can change the account alone. The master key is marked. */
export function AccountSignersWidget({ index, signers, master, high }: { index?: number; signers: { key: string; weight: number; type: string }[]; master: string; /** Null when the response did not carry the high threshold. */ high: number | null }) {
  const top = [...signers].sort((a, b) => b.weight - a.weight).slice(0, 3);
  // Without the high threshold a weight has nothing to be measured against: no bar is drawn, and the threshold is a dash.
  const full = high === null ? null : Math.max(high, 1);
  return (
    <Widget size="medium" index={index} label="Signers by weight">
      <WidgetHeader icon={<PersonKey20Filled />} tint="var(--ios-indigo)" title="Signers" subtitle={`${signers.length} key${signers.length === 1 ? "" : "s"} · ${high === null ? "high threshold not reported" : "weight towards the high threshold"}`} />
      {top.length ? (
        <ul className="mt-auto flex flex-col">
          {top.map((signer, i) => (
            <li key={signer.key} className={cn("flex h-[34px] items-center gap-3", i > 0 && "border-t-[0.5px] border-split")}>
              <span className="flex w-[124px] shrink-0 items-center gap-1.5">
                {isAddress(signer.key) ? <Address id={signer.key} /> : <span className="truncate font-mono text-xs text-secondary">{shorten(signer.key, 4)}</span>}
                {signer.key === master && <span className="shrink-0 rounded-full bg-ios-indigo/15 px-1.5 text-[9px] leading-4 font-semibold text-ios-indigo">master</span>}
              </span>
              <Track share={full === null || !signer.weight ? null : signer.weight / full} tint={full !== null && signer.weight >= full ? "var(--ios-indigo)" : "color-mix(in oklab, var(--ios-indigo) 60%, transparent)"} index={index} order={i} className="h-1.5 min-w-0 flex-1" />
              <span className="w-12 shrink-0 text-right text-[13px] font-semibold text-heading tabular" title={`Weight ${signer.weight}; high threshold ${high ?? "not reported"}`}>
                {signer.weight}
                <span className="text-[11px] font-medium text-tertiary">/{high ?? "—"}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-auto text-[12px] leading-relaxed text-tertiary">The account record lists no signers.</p>
      )}
    </Widget>
  );
}
