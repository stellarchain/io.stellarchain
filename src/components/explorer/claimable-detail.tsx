"use client";

// The claimable balance page: what is held, who can claim it and when.
import { useCallback, useMemo } from "react";
import { ArrowUpRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useClaimObservation } from "@/hooks/use-claim-observation";
import { cachedRead, useExplorerQuery } from "@/hooks/use-explorer-query";
import { claimantReadings, claimTrack, type ClaimantReading, type ClaimantState } from "@/lib/claim-detail";
import { parseClaimableDetail } from "@/lib/claimable-detail-read";
import { exactAssetAmount } from "@/lib/asset-detail-model";
import { assetCode } from "@/lib/explorer-discovery";
import { OrionHttpError } from "@/lib/orion-error";
import { ORION_ORIGIN } from "@/lib/orion-origin.mjs";
import { number } from "@/lib/stellar-model";
import { ClaimAmountWidget } from "@/widgets/stellar/claim-amount";
import { ClaimLifecyclePreviewWidget } from "@/widgets/stellar/claim-lifecycle-preview";
import { ClaimModifiedWidget } from "@/widgets/stellar/claim-modified";
import { ClaimPartiesWidget } from "@/widgets/stellar/claim-parties";
import { ClaimReserveWidget } from "@/widgets/stellar/claim-reserve";
import { ClaimWindowsWidget } from "@/widgets/stellar/claim-windows";
import { StatusPill, type Tone } from "@/widgets/stellar/_parts";
import { Address } from "./address";
import { AssetIcon } from "./asset-icon";
import { DetailSkeleton, QueryError } from "./discovery-ui";
import { CopyButton, EntityPreviewLink, EntityWatchButton, PersonalLabel } from "./entity-controls";
import { RawJson } from "./json-block";
import { EntityHero, HeroIdentifier } from "./page-header";
import { useStellar } from "./stellar-provider";

const STATE: Record<ClaimantState, { label: string; tone: Tone }> = {
  open: { label: "Can claim now", tone: "green" },
  later: { label: "Opens later", tone: "yellow" },
  closed: { label: "Window closed", tone: "neutral" },
  never: { label: "Never", tone: "neutral" },
  unverified: { label: "Unverified", tone: "red" },
};
const ROLE = { recipient: "Recipient", sponsor: "Reserve sponsor", marker: "Marker" } as const;

/** The balance as a whole: open when a recipient can claim now, else waiting, lapsed or unreadable. */
function balanceStatus(readings: ClaimantReading[]): { label: string; tone: Tone } {
  const recipients = readings.filter((reading) => reading.role === "recipient");
  const pool = recipients.length ? recipients : readings;
  if (pool.some((reading) => reading.state === "unverified")) return { label: "Unverified", tone: "red" };
  if (pool.some((reading) => reading.state === "open")) return { label: "Claimable now", tone: "green" };
  if (pool.some((reading) => reading.state === "later")) return { label: "Time-locked", tone: "yellow" };
  return { label: "Lapsed", tone: "neutral" };
}

export function ClaimableDetailPage({ id }: { id: string }) {
  const { now, ledgers } = useStellar();
  const path = "/claimable_balances/" + encodeURIComponent(id);
  const load = useCallback(async () => {
    try {
      return { balance: await cachedRead(path, true, raw => parseClaimableDetail(raw, id)) };
    } catch (error) {
      if (error instanceof OrionHttpError && error.status === 404) return { notFound: error.message };
      throw error;
    }
  }, [path, id]);
  const read = useExplorerQuery(path, load);
  const balance = read.data?.balance;
  const observedBalances = useMemo(() => balance ? [balance] : [], [balance]);
  const observedAt = useClaimObservation(observedBalances);
  const readings = useMemo(() => (balance && observedAt ? claimantReadings(balance, observedAt) : null), [balance, observedAt]);
  const track = useMemo(() => (balance && readings ? claimTrack(balance, readings, observedAt) : null), [balance, readings, observedAt]);
  const reference = useMemo(() => ({ kind: "claimable" as const, id }), [id]);
  if (!balance) {
    const error = read.data?.notFound ?? read.error;
    return error
      ? <div className="explorer-page"><QueryError error={error} retry={read.retry} /></div>
      : <DetailSkeleton label="claimable balance" />;
  }
  const status = readings ? balanceStatus(readings) : { label: "Reading conditions", tone: "neutral" as Tone };
  const code = assetCode(balance.asset), native = balance.asset === "native";
  const modified = balance.last_modified_time;
  const baseReserve = ledgers[0]?.base_reserve_in_stroops ?? null;
  return (
    <div className="explorer-page">
      <QueryError error={read.error} retry={read.retry} />
      <EntityHero
        media={<AssetIcon asset={balance.asset} className="size-12" />}
        title="Claimable balance"
        badges={<Badge variant="secondary">{exactAssetAmount(balance.amount)} {code}</Badge>}
        identifier={
          <>
            <HeroIdentifier value={balance.id} chars={8} />
            <CopyButton value={balance.id} label="Copy balance ID" subtle iconOnly />
          </>
        }
        facts="Held until a claimant meets its conditions"
        actions={
          <>
            <EntityWatchButton reference={reference} compact />
            <PersonalLabel reference={reference} compact />
            <CopyButton label="Copy page link" iconOnly />
            <Button variant="ghost" size="sm" asChild>
              <a href={ORION_ORIGIN + path} target="_blank" rel="noreferrer">
                API
                <ArrowUpRight data-icon="inline-end" />
              </a>
            </Button>
          </>
        }
      />
      <div className="shelf-grid">
        <div className="bento">
          <ClaimAmountWidget index={0} amount={balance.amount} asset={balance.asset} status={status} />
          <ClaimWindowsWidget index={1} readings={readings} track={track} now={observedAt} />
          <ClaimPartiesWidget index={2} readings={readings} />
          <ClaimReserveWidget index={3} claimants={balance.claimants.length} baseReserve={baseReserve} sponsor={balance.sponsor} />
          <ClaimModifiedWidget index={4} ledger={balance.last_modified_ledger} time={balance.last_modified_time} now={now} />
          <ClaimLifecyclePreviewWidget index={5} />
        </div>
      </div>
      <Card role="region" aria-label="Claimants" className="gap-0 py-0">
        <CardHeader className="border-b-[0.5px] border-split py-4">
          <CardTitle><h2>Claimants</h2></CardTitle>
          <CardDescription>Eligible addresses and their on-chain claim conditions, in words and exactly as recorded.</CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          <ul>
            {(readings ?? balance.claimants.map((claimant) => ({ destination: claimant.destination, predicate: claimant.predicate, role: null, state: null, words: null }))).map((claimant, order) => (
              <li key={claimant.destination + order} className="grid min-w-0 gap-x-4 gap-y-2 border-split px-4 py-3 not-first:border-t-[0.5px] md:grid-cols-[minmax(0,15rem)_minmax(0,1fr)_auto] md:items-center">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex min-w-0 flex-col">
                    <span className="min-w-0 truncate text-[0.8125rem] font-medium text-heading"><Address id={claimant.destination} copy /></span>
                    {claimant.role && <span className="text-[0.6875rem] text-tertiary">{ROLE[claimant.role]}</span>}
                  </div>
                </div>
                <div className="flex min-w-0 flex-col gap-1">
                  {claimant.words && <p className="text-[0.8125rem] leading-5 text-secondary">Can claim <span className="font-medium text-heading">{claimant.words}</span>.</p>}
                  {claimant.predicate !== undefined && <details className="group/predicate min-w-0">
                    <summary className="inline-flex min-h-6 cursor-pointer list-none items-center rounded-sm text-[0.6875rem] text-tertiary outline-none hover:text-secondary focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                      <span className="group-open/predicate:hidden">Show exact predicate</span>
                      <span className="hidden group-open/predicate:inline">Hide exact predicate</span>
                    </summary>
                    <RawJson value={claimant.predicate} name="Claim predicate" label="Copy claim predicate JSON" className="mt-1" />
                  </details>}
                </div>
                {claimant.state && <StatusPill tone={STATE[claimant.state].tone} className="justify-self-start md:justify-self-end">{STATE[claimant.state].label}</StatusPill>}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
      <Card role="region" aria-label="On-chain details" className="gap-0 py-0">
        <CardHeader className="border-b-[0.5px] border-split py-4">
          <CardTitle><h2>On-chain details</h2></CardTitle>
          <CardDescription>Source-reported values for this claimable balance.</CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          <dl>
            {[
              { label: "Balance ID", value: <span className="font-mono text-xs break-all">{balance.id}</span> },
              { label: "Amount", value: <span className="font-mono text-xs break-all">{balance.amount} {code}</span> },
              { label: "Asset", value: native ? <EntityPreviewLink reference={{ kind: "asset", id: "XLM" }}>XLM · native</EntityPreviewLink> : <EntityPreviewLink reference={{ kind: "asset", id: balance.asset }}><span className="font-mono text-xs break-all">{balance.asset}</span></EntityPreviewLink> },
              { label: "Claimants", value: number(balance.claimants.length) },
              { label: "Sponsor", value: balance.sponsor ? <Address id={balance.sponsor} copy /> : "—" },
              { label: "Last modified ledger", value: <EntityPreviewLink reference={{ kind: "ledger", id: String(balance.last_modified_ledger) }}>#{number(balance.last_modified_ledger)}</EntityPreviewLink> },
              { label: "Updated", value: modified ? <time dateTime={modified}>{new Date(modified).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "UTC" })} UTC</time> : "—" },
            ].map((row) => (
              <div key={row.label} className="grid min-w-0 gap-x-4 gap-y-1 border-split px-4 py-3 not-first:border-t-[0.5px] sm:grid-cols-[12rem_minmax(0,1fr)] sm:items-center">
                <dt className="text-[0.8125rem] text-tertiary">{row.label}</dt>
                <dd className="min-w-0 text-[0.8125rem] text-heading">{row.value}</dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>
    </div>
  );
}
