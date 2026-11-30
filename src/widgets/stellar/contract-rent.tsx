"use client";

import { Receipt20Filled } from "@fluentui/react-icons";
import type { ContractExpiry } from "@/hooks/use-contract-expiry";
import type { useSorobanSettings } from "@/hooks/use-soroban-settings";
import { number } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";

type SettingsRead = ReturnType<typeof useSorobanSettings>;

export function ContractRentWidget({ index, expiry, settings }: {
  index?: number;
  expiry: ContractExpiry["snapshot"];
  settings: SettingsRead;
}) {
  const observation = expiry.data;
  const parameters = settings.data;
  const rent = parameters?.rent_model;
  const hasRentInputs = !!rent && Object.values(rent).some(value => value != null);
  const maxTtl = rent?.max_entry_ttl;
  const tracked = observation ? BigInt(observation.trackedEntries).toLocaleString("en-US") : null;
  const reason = !observation || !parameters || !hasRentInputs ? "An expiry snapshot and rent settings are required."
    : expiry.stale || settings.stale ? "Showing the last verified observations."
    : !observation.complete ? "Orion reports expiry for tracked entries only."
    : !parameters.coverage.complete ? "Orion reports partial rent settings."
    : observation.asOfLedger !== parameters.as_of_ledger ? "The observations describe different ledgers."
    : "A quote requires an exact footprint and metered entry sizes.";

  return (
    <Widget size="medium" index={index} label="Contract storage rent">
      <WidgetHeader icon={<Receipt20Filled />} tint="var(--ios-orange)" title="Storage rent" subtitle="Orion input coverage" />
      <p className="mt-2.5 text-[13px] font-semibold leading-4 text-heading">Whole-contract quote unavailable</p>
      <dl className="mt-2 grid grid-cols-[auto_1fr] items-baseline gap-x-2.5 gap-y-1 text-[11px] leading-4">
        <dt className="text-tertiary">Tracked entries</dt>
        <dd className="min-w-0 text-secondary tabular" title={observation?.asOf}>
          {observation ? `${tracked} · ledger #${number(observation.asOfLedger)}` : expiry.loading ? "Loading…" : "Unavailable"}
        </dd>
        <dt className="text-tertiary">Rent settings</dt>
        <dd className="min-w-0 text-secondary tabular" title={parameters?.as_of}>
          {hasRentInputs && parameters ? `Ledger #${number(parameters.as_of_ledger)}` : settings.loading ? "Loading…" : "Unavailable"}
        </dd>
        {maxTtl != null && <>
          <dt className="text-tertiary">Maximum lifetime</dt>
          <dd className="min-w-0 text-secondary tabular">{BigInt(maxTtl).toLocaleString("en-US")} ledgers</dd>
        </>}
      </dl>
      <p className="mt-auto pt-1 text-[11px] leading-[14px] text-tertiary">{reason}</p>
    </Widget>
  );
}
