"use client";
import { useMemo, useCallback } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { useExplorerRead } from "@/hooks/use-explorer-query";
import { useInvestigations } from "@/hooks/use-investigations";
import { useDirectory } from "@/hooks/use-directory";
import { useSubjectRisk } from "@/hooks/use-risk-signals";
import {
  contractReferences,
  contractInstanceStatus,
  type ContractDetail,
} from "@/lib/contract-detail";
import { contractSummaryPath, parseContractSummary } from "@/lib/contract-summary-read";
import { contractRowMetrics } from "@/lib/contract-directory";
import { rankingMetrics, rankingPeriod } from "@/lib/contract-rankings";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { number } from "@/lib/stellar-model";
import { isContractInspection, type ContractView } from "@/lib/contract-sections";
import { ContractNavigation, ContractCodeNavigation } from "./contract-navigation";
import { ContractCompare } from "./contract-compare";
import { ContractRead } from "./contract-read";
import { ContractStorageBoard } from "./contract-storage-board";
import { tokenIdentity, verifiedContractAsset } from "@/lib/contract-token";
import { ContractCode } from "./contract-code";
import { useAccountQuery } from "./account-query";
import { useStellar } from "./stellar-provider";
import { QueryError } from "./discovery-ui";
import {
  CopyButton,
  EntityWatchButton,
  PersonalLabel,
} from "./entity-controls";
import { IdenticonTile } from "./account-identicon";
import { entityName } from "./entity-name";
import { RiskWarning } from "./risk-warning";
import {
  ContractAddress,
  ContractJson,
  ContractQr,
  ContractFunctions,
  ContractFunctionTools,
  ContractState,
  ContractStorageTools,
  ContractEvents,
  ContractEventsTools,
} from "./contract-detail-ui";
import {
  ContractObservedChart,
  ContractCalls,
  ContractCallTools,
  useContractCalls,
  type ContractCallsRead,
} from "./contract-call-workspace";
import { ContractAnalytics } from "./contract-analytics";
import { ScopedTransactions } from "./scoped-transactions";
import { ListTools } from "./account-tab-tools";
import { ListToolbar } from "./list-toolbar";
import { EntityHero, HeroIdentifier } from "./page-header";
import { useContractHistory, useContractLatestCalls } from "@/hooks/use-contract-pulse";
import { ContractAccountsWidget } from "@/widgets/stellar/contract-accounts";
import { ContractCallersTrendWidget } from "@/widgets/stellar/contract-callers-trend";
import { ContractFlowsWidget } from "@/widgets/stellar/contract-flows";
import { ContractFootprintWidget } from "@/widgets/stellar/contract-footprint";
import { ContractFunctionMixWidget } from "@/widgets/stellar/contract-function-mix";
import { ContractHistoryWidget } from "@/widgets/stellar/contract-history";
import { IdentityWidget } from "@/widgets/stellar/identity-card";
import { IdentityProfileWidget } from "@/widgets/stellar/identity-profile";
import { ContractLatestCallsWidget } from "@/widgets/stellar/contract-latest-calls";
import { ContractRelationsWidget } from "@/widgets/stellar/contract-relations";
import { ContractTopCallersWidget } from "@/widgets/stellar/contract-top-callers";
import { ContractArtifactWidget } from "@/widgets/stellar/contract-artifact";
import { ContractCallsWidget } from "@/widgets/stellar/contract-calls";
import { ContractInstanceWidget } from "@/widgets/stellar/contract-instance";
import { ContractInterfaceWidget } from "@/widgets/stellar/contract-interface";
import { TIGHT_HIDE } from "@/widgets/stellar/_contracts-parts";
import { ContractLastCallWidget } from "@/widgets/stellar/contract-last-call";
import { ContractSuccessWidget } from "@/widgets/stellar/contract-success";
import { ContractTokenWidget } from "@/widgets/stellar/contract-token";
import { ContractTokenHoldersWidget } from "@/widgets/stellar/contract-token-holders";
import { ContractTokenTransfersWidget } from "@/widgets/stellar/contract-token-transfers";

export function ContractDetailPage({
  id,
  view: currentView = "overview",
}: {
  id: string;
  view?: ContractView;
}) {
  const { params, change } = useAccountQuery();
  const path = contractSummaryPath(id);
  const valid = path !== null;
  // Code and Compare read the deployed artifact themselves, so they survive a failed summary.
  const independentCode = valid && (currentView === "code" || currentView === "compare");
  const decode = useCallback((value: unknown) => parseContractSummary(value, id), [id]);
  const read = useExplorerRead(path, { decode });
  const calls = useContractCalls(id, valid && currentView === "activity");
  const personal = useInvestigations(),
    { now, ledgers } = useStellar();
  const data = read.data;
  const reference = useMemo(() => ({ kind: "contract" as const, id }), [id]);
  const type =
    data?.executable_type === "stellar_asset"
      ? "Asset contract"
      : data?.executable_type === "wasm"
        ? "WASM contract"
        : "Contract";
  // The user's own label first, else the StellarChain Directory's.
  const directory = useDirectory(), listed = directory.index?.addresses.get(id) ?? null;
  const risk = useSubjectRisk("contract", id);
  const name = entityName({ noun: "contract", id, listed, personal: personal.labels["contract:" + id] || undefined, directoryUnavailable: !!directory.error });
  // Period totals from `stats`; 7d by default. Without `stats`, fall back to
  // the directory's retained 24h fields.
  const statsPeriod = rankingPeriod(params.get("stats") ?? "7d");
  const periodStats = data?.stats?.[statsPeriod];
  const metrics = data
    ? periodStats
      ? rankingMetrics({ contract_id: id, ...periodStats })
      : contractRowMetrics(data)
    : null;
  const periodLabel = periodStats
    ? statsPeriod === "all"
      ? "all time"
      : statsPeriod
    : "24h";
  const stats = !!data?.stats;
  // A token by its record, its executable type or a full SEP-41 interface.
  const token = useMemo(() => (data ? tokenIdentity(data) : null), [data]);
  const summaryPeriod = stats && currentView === "overview" && (
    <ListToolbar>
      <ToggleGroup type="single" value={statsPeriod} onValueChange={(v) => v && change({ stats: v === "7d" ? null : v })} aria-label="Summary period">
        <ToggleGroupItem value="24h">24H</ToggleGroupItem>
        <ToggleGroupItem value="7d">7D</ToggleGroupItem>
        <ToggleGroupItem value="30d">30D</ToggleGroupItem>
        <ToggleGroupItem value="all">All</ToggleGroupItem>
      </ToggleGroup>
    </ListToolbar>
  );
  return (
    <div className="explorer-page">
      <EntityHero
        kind="Contract"
        media={<IdenticonTile id={id} />}
        title={name.title}
        titleLabel={name.titleLabel}
        titleClassName={name.titleClassName}
        mark={name.mark}
        nameProps={name.nameProps}
        badges={
          <>
            {read.refreshing && <Spinner aria-label="Updating contract" />}
            {name.badge}
          </>
        }
        identifier={name.named ? <HeroIdentifier value={id} chars={8} /> : undefined}
        facts={[data && type, token && (token.token?.symbol ? `Token · ${token.token.symbol}` : "Token")]}
        actions={
          <>
            <EntityWatchButton reference={reference} compact />
            <PersonalLabel reference={reference} compact />
            <CopyButton value={id} label="Copy contract address" iconOnly />
            <ContractQr id={id} />
            {data && <ContractJson value={data} title="Contract record" iconOnly />}
          </>
        }
      />
      <RiskWarning signals={risk.signals} scope="contract" snapshot={risk.snapshot} self={id} />
      <QueryError
        error={
          !valid
            ? "Invalid Stellar contract address."
            : independentCode && read.error
              ? "Contract summary is temporarily unavailable. Deployed code is loaded independently below."
              : read.error
        }
        retry={read.retry}
      />
      {!data && !read.error && valid && !independentCode ? (
        // The shape of the board, so the page does not jump when the record arrives.
        <div className="shelf-grid" aria-hidden="true">
          <div className="bento">
            <Skeleton className="col-span-2 row-span-2 rounded-widget" />
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="rounded-widget" />
            ))}
            <Skeleton className="col-span-2 rounded-widget" />
            <Skeleton className="col-span-2 rounded-widget" />
            <Skeleton className="col-span-(--xl-span) row-span-2 rounded-widget" />
            <Skeleton className="col-span-2 row-span-2 rounded-widget" />
          </div>
        </div>
      ) : (
        (data || independentCode) && (
          <>
            <div className="explorer-tabs">
              <ContractNavigation id={id} view={currentView}>
                {currentView === "transactions" ? (
                  <ListTools
                    tab="transactions"
                    saveTitle="Contract transactions"
                  />
                ) : currentView === "activity" && data ? (
                  <ContractCallTools contract={data} calls={calls} />
                ) : currentView === "events" ? (
                  <ContractEventsTools />
                ) : (
                  summaryPeriod
                )}
              </ContractNavigation>
              {isContractInspection(currentView) && (
                <ContractCodeNavigation id={id} view={currentView}>
                  {currentView === "functions" && data ? (
                    <ContractFunctionTools />
                  ) : currentView === "storage" ? (
                    <ContractStorageTools />
                  ) : null}
                </ContractCodeNavigation>
              )}
              {currentView === "overview" && data ? (
                <section role="region" aria-label="Contract activity summary" className="explorer-section">
                  {(stats || (data.activity_coverage && metrics?.partial)) && (
                    <p className="text-xs text-tertiary">
                      {metrics?.partial ? "Partial coverage · counts cover indexed history" : "Complete for this period"}
                    </p>
                  )}
                  <ContractOverview
                    contract={data}
                    id={id}
                    head={ledgers[0]?.sequence}
                    now={now}
                    metrics={metrics}
                    period={periodLabel}
                    firstCall={periodStats?.first_invocation_at}
                    token={token}
                  />
                </section>
              ) : currentView === "code" ? (
                <ContractCode id={id} contract={data ?? { contract_id: id }} />
              ) : currentView === "activity" && data ? (
                <ContractActivity id={id} contract={data} calls={calls} />
              ) : currentView === "functions" && data ? (
                <ContractFunctions contract={data} id={id} />
              ) : currentView === "storage" ? (
                <>
                  <ContractStorageBoard id={id} contract={data} />
                  <ContractState id={id} />
                </>
              ) : currentView === "read" ? (
                <ContractRead
                  key={id}
                  id={id}
                  asset={data ? verifiedContractAsset(id, data)?.id ?? null : null}
                  stellarAsset={data?.executable_type === "stellar_asset"}
                />
              ) : currentView === "compare" ? (
                <ContractCompare id={id} contract={data ?? {}} />
              ) : currentView === "events" ? (
                <ContractEvents id={id} />
              ) : currentView === "insights" ? (
                <ContractAnalytics id={id} />
              ) : currentView === "transactions" ? (
                <ScopedTransactions
                  path={"/contracts/" + id + "/transactions"}
                  title="Related transactions"
                />
              ) : null}
            </div>
            {read.stale && (
              <p className="text-xs text-tertiary">
                Showing the last successful contract update.
              </p>
            )}
          </>
        )
      )}
    </div>
  );
}
/**
 * The contract as a board: its interface, the period's activity, its lifetime
 * and its code; then a month of daily history, what its newest calls invoke and
 * who sends them; then previews of data Orion does not expose yet. A contract
 * that presents as a token also shows its token facts, and previews of its
 * holders and transfers.
 */
function ContractOverview({
  contract,
  id,
  head,
  now,
  metrics,
  period,
  firstCall,
  token,
}: {
  contract: ContractDetail;
  id: string;
  head?: number;
  now: number;
  metrics: { calls: number | null; failed: number | null; callers: number | null; success: number | null; partial: boolean } | null;
  period: string;
  firstCall?: string;
  token: ReturnType<typeof tokenIdentity>;
}) {
  const status = contractInstanceStatus(contract, head);
  const refs = contractReferences(contract.instance_storage ?? [], id);
  const functions = Array.isArray(contract.functions) ? contract.functions : [];
  const asset = contract.executable_type === "stellar_asset";
  const boundAsset = token ? verifiedContractAsset(id, contract) : null;
  const label = period === "all time" ? "All time" : period.toUpperCase();
  const history = useContractHistory(id);
  const latest = useContractLatestCalls(id);
  return (
    <div className="shelf-grid">
      <div className="bento">
        <ContractInterfaceWidget index={0} id={id} functions={functions} asset={asset} />
        <ContractCallsWidget
          index={1}
          calls={metrics?.calls ?? null}
          failed={metrics?.failed ?? null}
          period={label}
          note={
            firstCall
              ? "First call " + new Date(firstCall).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })
              : "Retained invocation records"
          }
        />
        <ContractAccountsWidget index={2} callers={metrics?.callers ?? null} calls={metrics?.calls ?? null} period={label} />
        <ContractSuccessWidget
          index={3}
          rate={metrics?.success ?? null}
          subtitle={label}
          note={metrics?.failed === null || metrics?.failed === undefined ? "Outcome coverage unavailable" : number(metrics.failed) + " failed calls"}
        />
        <ContractLastCallWidget index={4} lastSeenAt={contract.last_seen_at} now={now} />
        <ContractInstanceWidget
          index={5}
          status={status}
          liveUntil={contract.live_until_ledger}
          head={head}
          modified={contract.last_modified_ledger}
          created={contract.created_ledger}
          storageHref={"/contracts/" + id + "/storage"}
        />
        <ContractArtifactWidget
          index={6}
          wasmHash={contract.wasm_hash}
          size={contract.wasm_size_bytes}
          asset={asset}
          copy={contract.wasm_hash ? <CopyButton value={contract.wasm_hash} label="Copy code hash" iconOnly /> : undefined}
          reference={
            refs.length > 0 ? (
              <>
                <span className="shrink-0">Stored reference · {refs[0].key}</span>
                <ContractAddress id={refs[0].id} />
              </>
            ) : undefined
          }
          actions={
            <>
              <Button variant="outline" size="sm" asChild>
                <Link href={"/contracts/" + id + "/code?artifact=source"}>Source code</Link>
              </Button>
              <Button variant="outline" size="sm" asChild>
                <Link href={"/contracts/" + id + "/code?artifact=wasm"}>Deployed WASM</Link>
              </Button>
              <Button variant="ghost" size="sm" asChild className={TIGHT_HIDE}>
                <Link href={"/contracts/" + id + "/functions"}>Interface</Link>
              </Button>
              {!asset && <Button variant="ghost" size="sm" asChild>
                <Link href={"/contracts/" + id + "/compare#versions"}>Compare deployed code</Link>
              </Button>}
            </>
          }
        />
        {token && <ContractTokenWidget index={7} token={token.token} exposed={token.interface} kind={token.kind} />}
        <ContractHistoryWidget index={7} id={id} days={history.days} loading={history.loading} error={history.error} />
        {/* What the Directory says about this contract, and what it could say (R-DIR-1). The pair sits
            here because two mediums after the history chart tile at four and six columns for every
            variant; one alone, or the pair elsewhere, leaves a gap beside a large widget. */}
        <IdentityWidget index={8} kind="contract" id={id} />
        <IdentityProfileWidget index={9} kind="contract" id={id} />
        <ContractFunctionMixWidget index={8} id={id} calls={latest.summary.calls} now={now} loading={latest.loading} error={latest.error} />
        <ContractLatestCallsWidget index={9} id={id} calls={latest.summary.calls} now={now} loading={latest.loading} error={latest.error} />
        <ContractTopCallersWidget index={10} calls={latest.summary.calls} loading={latest.loading} error={latest.error} />
        <ContractCallersTrendWidget index={11} days={history.days} loading={history.loading} />
        <ContractFootprintWidget index={12} days={history.days} loading={history.loading} />
        <ContractFlowsWidget index={13} id={id} now={now} />
        <ContractRelationsWidget index={14} id={id} calls={latest.summary.calls} loading={latest.loading} error={latest.error} />
        {/* This order tiles at two, four and six columns for a token, a WASM contract and an asset contract alike. */}
        {token && <ContractTokenHoldersWidget index={15} asset={boundAsset} />}
        {token && <ContractTokenTransfersWidget index={16} asset={boundAsset} />}
      </div>
    </div>
  );
}
function ContractActivity({
  contract,
  id,
  calls,
}: {
  contract: ContractDetail;
  id: string;
  calls: ContractCallsRead;
}) {
  return (
    <>
      <ContractObservedChart calls={calls} id={id} />
      <ContractCalls contract={contract} id={id} calls={calls} />
    </>
  );
}
