"use client";

import { ArrowRight16Regular, Money20Filled } from "@fluentui/react-icons";
import { RefreshCw } from "lucide-react";
import Link from "next/link";
import { useCallback, useState } from "react";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cachedRead, useExplorerQuery } from "@/hooks/use-explorer-query";
import { contractFlowPath, contractFlowRequest, parseContractFlows, type ContractFlowScope } from "@/lib/contract-flows";
import { assetCode } from "@/lib/explorer-discovery";
import { scopedExplorerPath } from "@/lib/network-epoch-client";
import { IS_MAINNET, ORION_ORIGIN } from "@/lib/orion-origin.mjs";
import { classifySearch, entityHref, isCanonicalClassicAssetId, shorten, utcDateTime } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { Placeholder } from "./_parts";

const scopes = {
  both: "All",
  participant: "Participant",
  caused: "Execution",
} as const;
const directions = { inbound: "Inbound", outbound: "Outbound", self: "Self transfer", caused_transfer: "Execution transfer" };
const label = (value: string) => value.length > 20 ? shorten(value) : value;

function MovementAddress({ address }: { address: string }) {
  const ref = classifySearch(address);
  return ref ? <Link href={entityHref(ref)} title={address} className="text-ios-blue hover:underline">{label(address)}</Link> :
    <span title={address}>{label(address)}</span>;
}

export function ContractFlowsWidget({ id, now, index }: { id: string; now: number; index?: number }) {
  const [scope, setScope] = useState<ContractFlowScope>("both");
  const path = contractFlowPath(id, scope, now);
  const load = useCallback((fresh: boolean) => {
    const request = contractFlowRequest(new URL(path!, ORION_ORIGIN))!;
    return cachedRead(path!, fresh, value => parseContractFlows(value, request));
  }, [path]);
  const read = useExplorerQuery(path, load, { refreshInterval: 300_000 });
  const data = read.data;
  const covered = data?.days.filter(day => day.complete).length;
  const records = data?.records ?? [];
  const coverageText = data
    ? `${covered}/${data.days.length} complete UTC days${data.coverage.complete ? "" : " · Partial history"}${read.stale ? " · Last verified" : ""}`
    : "Indexed token transfers";

  return (
    <Widget size="xlarge" index={index} label="Value moved through this contract">
      <WidgetHeader icon={<Money20Filled />} tint="var(--ios-green)" title="Value moved" subtitle={coverageText}
        extra={path && <div className="flex shrink-0 items-center gap-1">
          <Button variant="ghost" size="icon-sm" aria-label="Refresh contract movements" disabled={read.refreshing} onClick={read.retry}><RefreshCw /></Button>
          {data && <Button variant="ghost" size="icon-sm" asChild>
            <a href={scopedExplorerPath("/api/horizon" + path)} target="_blank" rel="noreferrer"
              aria-label="Open recorded contract movements" title="Open recorded contract movements">
              <ArrowRight16Regular />
            </a>
          </Button>}
        </div>} />
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        <ToggleGroup type="single" size="sm" value={scope}
          onValueChange={value => { if (Object.hasOwn(scopes, value)) setScope(value as ContractFlowScope); }}
          aria-label="Contract movement scope">
          {Object.entries(scopes).map(([value, name]) => <ToggleGroupItem key={value} value={value}>{name}</ToggleGroupItem>)}
        </ToggleGroup>
        {data && <p className="text-[11px] text-tertiary tabular">{data.days[0].date} to {data.days.at(-1)!.date} UTC</p>}
      </div>
      {read.loading ? <Placeholder className="mt-4 h-24" /> : !data ? (
        <p role="status" className="my-auto text-center text-sm text-tertiary">Contract movements unavailable.</p>
      ) : records.length ? (
        <>
          <ol aria-label="Recorded contract movements" className="mt-2 min-h-0 flex-1 divide-y divide-split overflow-y-auto pr-1">
            {records.map(row => {
              const classic = isCanonicalClassicAssetId(row.canonical_id);
              const asset = classic ? assetCode(row.canonical_id) : shorten(row.token_contract_id);
              const href = entityHref(classic
                ? { kind: "asset", id: row.canonical_id === "native" ? "XLM" : row.canonical_id }
                : { kind: "contract", id: row.token_contract_id });
              const time = utcDateTime(row.closed_at);
              const usd = row.usd_valuation;
              return (
                <li key={row.movement_id} className="flex min-w-0 flex-wrap items-start justify-between gap-x-3 gap-y-1 py-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-medium text-heading">{directions[row.direction]}
                      {row.is_participant && row.is_caused_by_contract && <span className="text-tertiary"> · During execution</span>}
                    </p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-1 text-[11px] text-tertiary">
                      <MovementAddress address={row.from} /> <span aria-hidden>→</span><span className="sr-only">to</span> <MovementAddress address={row.to} />
                    </p>
                  </div>
                  <div className="min-w-0 text-right">
                    <p className="break-all font-medium text-heading tabular">{row.amount} <Link href={href} title={row.canonical_id} className="text-ios-blue hover:underline">{asset}</Link></p>
                    <p className="mt-0.5 text-[11px] text-tertiary">
                      {IS_MAINNET && <>
                        {usd.available ? <span title={`${usd.provenance}, ${utcDateTime(usd.price_timestamp!)}`}>{"$"}{usd.value_usd} est.</span> : <span>USD unavailable</span>}
                        <span aria-hidden> · </span>
                      </>}
                      <Link href={entityHref({ kind: "operation", id: row.operation_id })} title={row.event_id}
                        aria-label={`Open operation ${row.operation_id}, ${time}`} className="text-ios-blue hover:underline"><time dateTime={row.closed_at}>{time}</time></Link>
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
          <p className="mt-1 text-[11px] leading-4 text-tertiary">
            {data.hasMore ? `Showing ${records.length} operation-backed observations from the first page. ` : ""}
            {data.transactionEventCount > 0 ? "Transaction-level events are available in the source response. " : ""}
            {IS_MAINNET && (data.usdCoverage.complete ? "USD estimates from Orion." : "Some recorded movements have no USD quote.")}
          </p>
        </>
      ) : (
        <p role="status" className="my-auto text-center text-sm text-tertiary">
          {data.transactionEventCount > 0 ? "The source response contains transaction-level events." :
            data.coverage.complete ? "No committed movements observed in this scope." : "No movements in the retained evidence. History is partial."}
        </p>
      )}
    </Widget>
  );
}
