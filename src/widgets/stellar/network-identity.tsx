"use client";

import { Globe20Filled } from "@fluentui/react-icons";
import { CopyButton } from "@/components/explorer/entity-controls";
import { useNetworkRoot } from "@/hooks/use-network-root";
import { networkName } from "@/lib/network-facts";
import { number } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { Placeholder, StatusPill } from "./_parts";
import { FactRow } from "./_records-parts";

/**
 * Stellar · medium. Which network this is: the passphrase every transaction is
 * signed against, in full and copyable, then the first ledger the API serves
 * and whether Orion declares that history complete.
 */
export function NetworkIdentityWidget({ index }: { index?: number }) {
  const { root, loading, error } = useNetworkRoot();
  const passphrase = root?.passphrase ?? null;
  const name = networkName(passphrase);
  const history = root?.history ?? null;
  const missing = loading ? "…" : "—";
  return (
    <Widget size="medium" index={index} label="Network identity">
      <WidgetHeader icon={<Globe20Filled />} tint="var(--ios-blue)" title="Network identity" subtitle="Passphrase and history served" extra={name ? <StatusPill tone="blue">{name}</StatusPill> : undefined} />
      <div className="mt-2.5 flex min-h-9 items-center gap-2 rounded-xl bg-fill-quaternary py-1 pr-1 pl-2.5">
        {passphrase ? (
          <>
            <code className="min-w-0 flex-1 font-mono text-[11.5px] leading-4 break-words whitespace-normal text-heading">{passphrase}</code>
            <CopyButton value={passphrase} label="Copy network passphrase" iconOnly className="shrink-0" />
          </>
        ) : loading ? (
          <Placeholder className="h-4 w-48" />
        ) : (
          <span className="text-[12px] text-tertiary">{error ?? "Passphrase not reported"}</span>
        )}
      </div>
      <dl className="mt-auto flex min-w-0 flex-col">
        <FactRow label="History from">{history ? `ledger ${number(history.from)}` : missing}</FactRow>
        <FactRow label="Coverage">{history ? (history.complete === true ? "Complete to the latest ledger" : history.complete === false ? "Incomplete" : "Not declared") : missing}</FactRow>
      </dl>
    </Widget>
  );
}
