"use client";

import Link from "next/link";
import { BracesVariable20Filled } from "@fluentui/react-icons";
import { groupDigits } from "@/lib/fee-market";
import { compact, number, utcDateTime } from "@/lib/stellar-model";
import type { SorobanSettings } from "@/lib/soroban-settings";
import { Widget, WidgetHeader } from "@/motion/widget";
import { Placeholder } from "./_parts";

type Measurement = string | null | undefined;

function exact(value: Measurement, unit = "") {
  return value == null ? "Unavailable" : `${groupDigits(value)}${unit ? ` ${unit}` : ""}`;
}

export function NetworkSorobanSettingsWidget({ index, settings, loading }: {
  index?: number;
  settings?: SorobanSettings;
  loading: boolean;
}) {
  const compute = settings?.compute, access = settings?.ledger_access;
  const bandwidth = settings?.bandwidth, archival = settings?.state_archival;
  const limits: readonly [string, Measurement, Measurement, number | null | undefined, string][] = [
    ["CPU instructions", compute?.tx_max_instructions, compute?.ledger_max_instructions, compute?.last_modified_ledger, "instructions"],
    ["Disk entries read", access?.tx_max_disk_read_entries, access?.ledger_max_disk_read_entries, access?.last_modified_ledger, "entries"],
    ["Entries written", access?.tx_max_write_ledger_entries, access?.ledger_max_write_ledger_entries, access?.last_modified_ledger, "entries"],
    ["Disk bytes read", access?.tx_max_disk_read_bytes, access?.ledger_max_disk_read_bytes, access?.last_modified_ledger, "bytes"],
    ["Bytes written", access?.tx_max_write_bytes, access?.ledger_max_write_bytes, access?.last_modified_ledger, "bytes"],
    ["Transaction bytes", bandwidth?.tx_max_size_bytes, bandwidth?.ledger_max_txs_size_bytes, bandwidth?.last_modified_ledger, "bytes"],
  ];
  const facts: readonly [string, Measurement, string, number | null | undefined][] = [
    ["CPU fee per 10k instructions", compute?.fee_rate_per_instructions_increment, "stroops", compute?.last_modified_ledger],
    ["Per disk entry read", access?.fee_disk_read_ledger_entry_stroops, "stroops", access?.last_modified_ledger],
    ["Per entry written", access?.fee_write_ledger_entry_stroops, "stroops", access?.last_modified_ledger],
    ["Temporary state minimum", archival?.min_temporary_ttl, "ledgers", archival?.last_modified_ledger],
    ["Persistent state minimum", archival?.min_persistent_ttl, "ledgers", archival?.last_modified_ledger],
    ["State lifetime maximum", archival?.max_entry_ttl, "ledgers", archival?.last_modified_ledger],
  ];
  const partial = settings && (!settings.coverage.complete ||
    limits.some(([, transaction, ledger]) => transaction == null || ledger == null) || facts.some(([, value]) => value == null));

  return (
    <Widget size="large" index={index} label="Soroban limits">
      <WidgetHeader icon={<BracesVariable20Filled />} tint="var(--ios-purple)" title="Soroban limits" subtitle="Transaction against ledger" />
      {!settings ? (
        loading ? <Placeholder className="mt-2.5 flex-1" /> : <p className="mt-3 text-sm text-secondary">Soroban settings unavailable.</p>
      ) : (
        <>
          <ul className="mt-2.5 flex min-h-0 flex-1 flex-col justify-between" aria-label="Reported resource limits">
            {limits.map(([label, transaction, ledger, modified, unit]) => {
              const ratio = ledger && Number(ledger) > 0 && transaction != null ? Math.min(100, 100 * Number(transaction) / Number(ledger)) : null;
              const details = `${exact(transaction, unit)} per transaction, ${exact(ledger, unit)} per ledger${modified ? `. Last changed in ledger ${number(modified)}.` : ""}`;
              return (
                <li key={label} className="flex min-w-0 flex-col gap-1">
                  <span className="flex items-baseline justify-between gap-2 text-[11px] leading-4" title={details}>
                    <span className="min-w-0 truncate font-medium text-heading">{label}</span>
                    <span className="sr-only">{details}</span>
                    <span aria-hidden className="shrink-0 text-tertiary tabular">{transaction == null ? "—" : compact(Number(transaction))} of {ledger == null ? "—" : compact(Number(ledger))}</span>
                  </span>
                  {ratio !== null && <span aria-hidden className="block h-1.5 overflow-hidden rounded-full bg-fill-tertiary"><span className="block h-full rounded-full bg-ios-purple" style={{ width: `${ratio}%` }} /></span>}
                </li>
              );
            })}
          </ul>
          <dl className="mt-2.5 grid shrink-0 grid-cols-2 gap-x-4 gap-y-1 border-t-[0.5px] border-split pt-2 text-[11px] leading-4">
            {facts.map(([label, value, unit, modified]) => (
              <div key={label} className="min-w-0" title={modified ? `Last changed in ledger ${number(modified)}` : undefined}>
                <dt className="truncate text-tertiary">{label}</dt>
                <dd className="truncate font-medium text-heading tabular">{exact(value, unit)}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-1.5 text-[11px] leading-4 text-tertiary" title={utcDateTime(settings.as_of)}>
            {partial && "Partial settings · "}<Link href={`/ledgers/${settings.as_of_ledger}`} className="underline underline-offset-2" prefetch={false}>Ledger {number(settings.as_of_ledger)}</Link>
          </p>
        </>
      )}
    </Widget>
  );
}
