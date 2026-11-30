"use client";

import { ArrowCircleUp20Filled } from "@fluentui/react-icons";
import { NavigationLink } from "@/components/explorer/navigation-link";
import { useExplorerRead } from "@/hooks/use-explorer-query";
import { NETWORK_UPGRADES_PATH, parseNetworkUpgrades, type NetworkUpgrades } from "@/lib/validator-telemetry";
import { Widget, WidgetHeader } from "@/motion/widget";
import { ValidatorTelemetryStatus, validatorEvidenceLink } from "./_validator-telemetry";
import { ledgerNumber, shortKey } from "./validators-parts";

const upgradeLabels = {
  protocol_version: "Protocol", base_fee: "Base fee", max_tx_set_size: "Transaction set limit",
  base_reserve: "Base reserve", flags: "Flags", config: "Soroban configuration",
};

function upgradeValue(value: NetworkUpgrades["history"][number]["to"]) {
  return typeof value === "object" ? shortKey(value.content_hash) : String(value);
}

const utcTime = (value: string) => `${value.slice(0, 10)} ${value.slice(11, 16)} UTC`;

export function NetworkUpgradesWidget({ index }: { index?: number }) {
  const query = useExplorerRead(NETWORK_UPGRADES_PATH, { decode: parseNetworkUpgrades });
  const data = query.data;
  return (
    <Widget size="medium" index={index} label="Protocol upgrades">
      <WidgetHeader icon={<ArrowCircleUp20Filled />} tint="var(--ios-indigo)" title="Protocol upgrades" subtitle="Orion’s observer and ledger history" />
      <ValidatorTelemetryStatus query={query} />
      {data && <>
        <p className="mt-2.5 shrink-0 text-xs text-secondary">
          {data.current ? <>
            <span className="font-semibold text-heading">Protocol {data.current.protocol_version}</span> · active since{" "}
            <NavigationLink href={`/ledgers/${data.current.since_ledger}`} prefetch={false} className={validatorEvidenceLink}>
              ledger {ledgerNumber(data.current.since_ledger)}
            </NavigationLink>
          </> : "Current protocol activation unavailable."}
        </p>
        <p className="mt-1 shrink-0 text-xs text-secondary">
          {data.pending.length ? `${data.pending.length} pending · ${data.pending_coverage.complete ? "Complete" : "Partial"} observer coverage`
            : data.pending_coverage.complete ? "No pending upgrades in the observer’s coverage." : "Pending status unconfirmed. Partial observer coverage."}
        </p>
        <p className="mt-1 shrink-0 text-xs text-tertiary">Observed <time dateTime={data.as_of}>{utcTime(data.as_of)}</time></p>
        <div role="region" aria-label="Upgrade evidence" tabIndex={0}
          className="mt-2 min-h-0 flex-1 overflow-y-auto rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {data.pending.length > 0 && <ul className="divide-y-[0.5px] divide-split text-xs" aria-label="Observed pending upgrades">
            {data.pending.map((row, index) => <li key={`${row.type}:${index}`} className="flex flex-col gap-1 border-b-[0.5px] border-split py-1.5">
              <span className="font-medium text-heading">{upgradeLabels[row.type]} {upgradeValue(row.value)}</span>
              <span className="text-secondary">{row.upgrade_time ? <time dateTime={row.upgrade_time}>{utcTime(row.upgrade_time)}</time> : "Schedule unavailable"}
                {row.armed_organisations != null && row.top_tier_organisations != null && <> · {row.armed_organisations} of {row.top_tier_organisations} organisations armed</>}
              </span>
              {row.votes?.length ? <ul aria-label="Validator votes" className="text-secondary">
                {row.votes.map(vote => <li key={vote.public_key} title={vote.public_key}>
                  {vote.organisation ? `${vote.organisation} · ` : ""}{shortKey(vote.public_key)} · {vote.armed ? "Armed" : "Unarmed"}
                </li>)}
              </ul> : null}
            </li>)}
          </ul>}
          {data.history.length ? <ul aria-label="Applied upgrades" className="divide-y-[0.5px] divide-split text-xs">
            {data.history.map(row => <li key={`${row.ledger}:${row.upgrade_order}`} className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 py-1.5">
              <span className="font-medium text-heading">{upgradeLabels[row.type]} {upgradeValue(row.to)}</span>
              <NavigationLink href={`/ledgers/${row.ledger}`} prefetch={false} className={validatorEvidenceLink} aria-label={`Open ledger ${ledgerNumber(row.ledger)}`}>
                <time dateTime={row.closed_at}>{row.closed_at.slice(0, 10)}</time>
              </NavigationLink>
            </li>)}
          </ul> : <p className="py-1.5 text-xs text-secondary">Orion returned no applied upgrades.</p>}
        </div>
      </>}
    </Widget>
  );
}
