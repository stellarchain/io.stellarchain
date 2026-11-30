"use client";

import { Server20Filled } from "@fluentui/react-icons";
import { NavigationLink } from "@/components/explorer/navigation-link";
import { useExplorerRead } from "@/hooks/use-explorer-query";
import { softwareVersion } from "@/lib/network-facts";
import { parseValidatorQuorum, VALIDATOR_QUORUM_PATH } from "@/lib/validator-telemetry";
import type { DirectoryName } from "@/lib/validators";
import { Widget, WidgetHeader } from "@/motion/widget";
import { ValidatorTelemetryStatus, validatorEvidenceLink } from "./_validator-telemetry";
import { ledgerNumber, shortKey } from "./validators-parts";

export function ValidatorsSoftwareWidget({ index, names }: { index?: number; names: ReadonlyMap<string, DirectoryName> }) {
  const query = useExplorerRead(VALIDATOR_QUORUM_PATH, { decode: parseValidatorQuorum });
  const data = query.data;
  const intersection = data?.intersection;
  const versions = data?.validators.filter(row => row.core_version).length;
  return (
    <Widget size="large" index={index} label="Validator software and quorum">
      <WidgetHeader icon={<Server20Filled />} tint="var(--ios-teal)" title="Node software and quorum" subtitle="Orion’s Stellar overlay observer" />
      <ValidatorTelemetryStatus query={query} />
      {data && <>
        <div className="mt-2.5 flex shrink-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-xs">
          <span className="font-medium text-heading">{versions} of {data.validators.length} software versions reported</span>
          <NavigationLink href={`/ledgers/${data.as_of_ledger}`} prefetch={false} className={validatorEvidenceLink}>
            Ledger {ledgerNumber(data.as_of_ledger)}
          </NavigationLink>
        </div>
        <p className="mt-1 shrink-0 text-xs text-secondary">
          {data.coverage.complete ? "Complete observer coverage" : "Partial observer coverage"}
          {data.coverage.gapless_from_ledger && <> · Gapless since ledger {ledgerNumber(data.coverage.gapless_from_ledger)}</>}
        </p>
        <dl className="mt-2 flex shrink-0 flex-wrap gap-x-4 gap-y-1 text-xs">
          <div>
            <dt className="text-tertiary">Quorum intersection</dt>
            <dd className="font-medium text-heading">
              {intersection?.checked_at_ledger && intersection.holds !== null ? <NavigationLink
                href={`/ledgers/${intersection.checked_at_ledger}`} prefetch={false} className={validatorEvidenceLink}
                aria-label={`${intersection.holds ? "Holds" : "Fails"} at ledger ${ledgerNumber(intersection.checked_at_ledger)}`}
              >{intersection.holds ? "Holds" : "Fails"}</NavigationLink> : "Unavailable"}
            </dd>
          </div>
          {data.min_blocking_set && <div>
            <dt className="text-tertiary">Minimum blocking set</dt>
            <dd className="font-medium text-heading">{data.min_blocking_set.validators} validators</dd>
          </div>}
          {data.min_splitting_set && <div>
            <dt className="text-tertiary">Minimum splitting set</dt>
            <dd className="font-medium text-heading">{data.min_splitting_set.validators} validators</dd>
          </div>}
        </dl>
        {data.validators.length ? <div role="region" aria-label="Observed validators and software" tabIndex={0}
          className="mt-2 min-h-0 flex-1 overflow-y-auto rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <ul className="divide-y-[0.5px] divide-split text-xs">
            {data.validators.map(row => {
              const release = softwareVersion(row.core_version);
              return <li key={row.public_key} className="flex min-w-0 items-center justify-between gap-2 py-1.5">
                <span className="min-w-0 truncate font-medium text-heading" title={row.public_key}>
                  {names.get(row.public_key)?.label || shortKey(row.public_key)}
                </span>
                <span className="flex shrink-0 flex-wrap justify-end gap-x-2 text-secondary">
                  <span title={row.core_version ?? undefined}>{release?.version ?? "Unknown release"}</span>
                  <span>{row.state === "missing" ? "Outside current observations" : row.state}</span>
                </span>
              </li>;
            })}
          </ul>
        </div> : <p className="mt-2 text-xs text-secondary">The observer returned no validator records.</p>}
      </>}
    </Widget>
  );
}
