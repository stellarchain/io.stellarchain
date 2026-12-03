"use client";

import { EXPLORER_NETWORK } from "@/lib/orion-origin.mjs";

import { Fragment, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Download, ListChecks } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cachedRead } from "@/hooks/use-explorer-query";
import { useInfiniteExplorerRead } from "@/hooks/use-infinite-explorer-read";
import { formatAccountBalance } from "@/lib/account-balances";
import { accountFlow, canFollow, counterpartyEvidence, FLOW_MAX_HOPS, flowCounterparts, flowFrequency, parseFlowPath, type FlowAsset, type FlowCounterpart, type FlowParty, type FlowSkipped } from "@/lib/account-flow";
import { accountPaymentsPath, parseAccountPaymentsPage, validateAccountPaymentContinuation } from "@/lib/account-payment-read";
import { describeArchiveCoverage, type ArchiveCoverage } from "@/lib/archive-coverage";
import type { AccountRecord } from "@/lib/entity-breakdown";
import { shorten } from "@/lib/stellar-model";
import { cn } from "@/lib/utils";
import { AccountCounterpartiesWidget } from "@/widgets/stellar/account-counterparties";
import { AccountCreatedPreviewWidget } from "@/widgets/stellar/account-created-preview";
import { IdentityWidget } from "@/widgets/stellar/identity-card";
import { IdentityFederationWidget } from "@/widgets/stellar/identity-federation";
import { AccountFlowWidget, flowAssetNames } from "@/widgets/stellar/account-flow";
import { AccountNetFlowWidget } from "@/widgets/stellar/account-net-flow";
import { AccountOriginWidget } from "@/widgets/stellar/account-origin";
import { WidgetSlot } from "@/motion/widget";
import { useAccountQuery } from "./account-query";
import { Address } from "./address";
import { ArchiveCoverageNotice } from "./archive-coverage-notice";
import { useStellar } from "./stellar-provider";
import { TransactionValue } from "./transaction-value";

/** The most payment records a window may hold. */
const WINDOW = 1000;
/** Counterpart rows listed before "Show all". */
const LISTED = 25;

interface EvidenceWindow {
  source: {
    provider: "Orion";
    path: string;
    headObservedAt: string | null;
  };
  scope: {
    recordsLoaded: number;
    oldest: string | null;
    newest: string | null;
    continuation: "window-limit" | "more-returned" | "end-of-response";
    maximumRecords: number;
    skipped: FlowSkipped;
    archiveCoverage: ArchiveCoverage;
  };
}

function readFlowPage(path: string, fresh?: boolean) {
  return cachedRead(path, fresh, (value, readStartedAt) => ({ ...parseAccountPaymentsPage(value, path), readStartedAt }));
}

/**
 * The Flow section of an account: who paid it and who it paid, as a picture
 * and as a table, then where the account came from. The picture is built from
 * one window of payment records (the latest 200, extended on request) and
 * always says so. A trace re-centres it on a counterpart: `flow_path` holds the
 * accounts stepped through, so a trace can be shared and stepped back, and only
 * the account at its end is read.
 */
export function AccountFlowView({ account }: { account: AccountRecord }) {
  const id = account.account_id;
  const { params, change } = useAccountQuery();
  const { now } = useStellar();
  const rawPath = params.get("flow_path");
  const path = useMemo(() => parseFlowPath(rawPath, id), [rawPath, id]);
  const focus = path.at(-1) ?? id;
  // A fixed window, not a live list: a picture that reshuffles every few seconds cannot be read.
  const source = accountPaymentsPath(focus, "", "flow");
  const read = useInfiniteExplorerRead(source, { live: false, read: readFlowPage, validateNext: validateAccountPaymentContinuation });
  const coverage = useMemo(() => describeArchiveCoverage(read.data
    ? [read.data, ...(read.continuationPages ?? [])]
    : []), [read.data, read.continuationPages]);
  const loaded = read.data?._embedded.records;
  const records = useMemo(() => loaded?.slice(0, WINDOW), [loaded]);
  const flow = useMemo(() => (records ? accountFlow(focus, records) : null), [records, focus]);
  const frequency = useMemo(() => (flow ? flowFrequency(flow) : null), [flow]);
  const wanted = params.get("flow_asset");
  const asset = flow?.assets.find((item) => item.asset === wanted) ?? flow?.assets[0];
  const counterparty = wanted === asset?.asset ? params.get("flow_counterparty") : null;
  const setPath = (next: readonly string[]) => change({ flow_path: next.length ? next.join(",") : null, flow_counterparty: null });
  const follow = (address: string) => {
    if (address === id) return setPath([]);
    const at = path.indexOf(address);
    setPath(at >= 0 ? path.slice(0, at + 1) : [...path, address]);
  };
  // A trace may step back to anywhere it has been, and forward while it has hops left.
  const followable = (address: string) => canFollow(address) && address !== focus && (path.length < FLOW_MAX_HOPS || address === id || path.includes(address));
  const capped = (loaded?.length ?? 0) > WINDOW || ((records?.length ?? 0) >= WINDOW && read.hasMore);
  const tracing = focus !== id;
  return (
    <div className="explorer-page">
      {read.data && <ArchiveCoverageNotice coverage={coverage} />}
      <div className="shelf-grid" role="region" aria-label="Payment flow and origin">
        <div className="bento">
          <AccountFlowWidget
            index={0}
            account={id}
            focus={focus}
            path={path}
            flow={flow}
            asset={asset}
            loading={read.loading || read.refreshing}
            error={read.error}
            onRetry={read.retry}
            onAsset={(value) => change({ flow_asset: value, flow_counterparty: null })}
            onFollow={follow}
            followable={followable}
            onStep={(step) => setPath(path.slice(0, step + 1))}
            older={read.hasMore ? { loading: read.loadingMore, error: read.loadError, load: () => void read.loadMore() } : undefined}
            capped={capped}
            exhausted={!!records && !read.hasMore && !capped && coverage.status !== "partial"}
          />
          {/* The same records over every asset, by how often an address appears rather than by amount. */}
          {frequency ? (
            frequency.counterparties.length > 0 && (
              <AccountCounterpartiesWidget index={1} counterparties={frequency.counterparties} received={frequency.received} sent={frequency.sent} subtitle={tracing ? "Of the traced account, over every asset" : "Over every asset, by transfers"} />
            )
          ) : (
            // Holds the cell while the records load, so the board does not reflow when they arrive.
            !read.error && <WidgetSlot size="large" />
          )}
          <AccountOriginWidget index={2} id={id} sequence={account.sequence} now={now} />
          {/* Who the Directory says this is, beside who created it. */}
          <IdentityWidget index={3} kind="account" id={id} />
          {/* Designed ahead of Orion: the accounts this one created (R-ACC-5). */}
          <AccountCreatedPreviewWidget index={4} />
          <AccountNetFlowWidget
            key={`net-flow:${focus}`}
            index={5}
            flow={flow}
            tracing={tracing}
            coverage={coverage.status}
            error={read.error}
            olderUnavailable={!!read.loadError}
            hasMore={read.hasMore}
            capped={capped}
          />
          <IdentityFederationWidget key={id} account={id} index={6} />
        </div>
      </div>
      {flow && asset && <Counterparts
        key={focus + asset.asset}
        evidenceWindow={{
          source: { provider: "Orion", path: source, headObservedAt: read.data ? new Date(read.data.readStartedAt).toISOString() : null },
          scope: {
            recordsLoaded: flow.loaded,
            oldest: flow.oldest,
            newest: flow.newest,
            continuation: capped ? "window-limit" : read.hasMore ? "more-returned" : "end-of-response",
            maximumRecords: WINDOW,
            skipped: flow.skipped,
            archiveCoverage: coverage,
          },
        }}
        asset={asset}
        name={flowAssetNames(flow.assets).get(asset.asset) ?? asset.code}
        account={id}
        focus={focus}
        trace={path}
        counterparty={counterparty}
        onInspect={address => change({ flow_asset: asset.asset, flow_counterparty: address })}
        onFollow={follow}
        followable={followable}
      />}
    </div>
  );
}

/** One direction's exact amount and its transfer count. `mark` names the direction where both share a cell. */
function Amount({ party, unit, mark }: { party: FlowParty | null; unit: string; mark?: "Received" | "Sent" }) {
  if (!party) return mark ? null : <span className="text-muted-foreground">—</span>;
  return (
    <span className="flex flex-col items-end gap-0.5">
      <span className="flex items-center gap-1.5 font-mono text-xs font-medium whitespace-nowrap text-foreground tabular-nums">
        {mark && (
          <>
            <span className={cn("size-1.5 shrink-0 rounded-full", mark === "Received" ? "bg-ios-green" : "bg-ios-blue")} aria-hidden />
            <span className="sr-only">{mark}</span>
          </>
        )}
        {formatAccountBalance(party.amount)} <span className="font-sans text-muted-foreground">{unit}</span>
      </span>
      <span className="text-[11px] whitespace-nowrap text-muted-foreground">
        {mark && <span className="sm:hidden">{mark.toLowerCase()} · </span>}
        {party.payments.toLocaleString("en-US")} transfer{party.payments === 1 ? "" : "s"}
      </span>
    </span>
  );
}

/** Every counterpart of the selected asset in the loaded records, both directions side by side: the picture as text. */
function Counterparts({
  evidenceWindow,
  asset,
  name,
  account,
  focus,
  trace,
  counterparty,
  onInspect,
  onFollow,
  followable,
}: {
  evidenceWindow: EvidenceWindow;
  asset: FlowAsset;
  name: string;
  account: string;
  focus: string;
  trace: readonly string[];
  counterparty: string | null;
  onInspect: (address: string | null) => void;
  onFollow: (address: string) => void;
  followable: (address: string) => boolean;
}) {
  const rows = useMemo(() => flowCounterparts(asset), [asset]);
  const [all, setAll] = useState(false);
  const pinnedIndex = rows.findIndex(row => row.address === counterparty);
  const shown = all ? rows : rows.slice(0, LISTED);
  if (!all && pinnedIndex >= LISTED) shown.push(rows[pinnedIndex]);
  const when = (at: string) => new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  return (
    <section aria-label="Counterparts" className="explorer-section">
      <h2 className="sr-only">Counterparts</h2>
      <Card className="min-w-0 gap-0 py-0">
        <CardContent className="px-0 [&_td:first-child]:pl-3 [&_td:last-child]:pr-3 [&_th:first-child]:pl-3 [&_th:last-child]:pr-3">
          <Table aria-label={`Counterparts in ${name}`}>
            <TableHeader>
              <TableRow>
                <TableHead>Address</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Received from</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Sent to</TableHead>
                <TableHead className="text-right sm:hidden">Received · sent</TableHead>
                <TableHead className="hidden text-right md:table-cell">Latest transfer · UTC</TableHead>
                <TableHead className="w-16">
                  <span className="sr-only">Evidence and trace</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((row) => (
                <Fragment key={row.address}>
                  <TableRow data-slot="flow-counterpart">
                    <TableCell className="max-w-[8.5rem] sm:max-w-none">
                      <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
                        <Address id={row.address} />
                        {row.address === account && <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] leading-none font-medium text-muted-foreground">this account</span>}
                      </span>
                    </TableCell>
                    <TableCell className="hidden text-right align-top sm:table-cell">
                      <Amount party={row.received} unit={asset.code} />
                    </TableCell>
                    <TableCell className="hidden text-right align-top sm:table-cell">
                      <Amount party={row.sent} unit={asset.code} />
                    </TableCell>
                    {/* Phones: both directions in one cell, each marked, so an exact amount is never broken across lines. */}
                    <TableCell className="text-right sm:hidden">
                      <span className="flex flex-col items-end gap-1.5">
                        <Amount party={row.received} unit={asset.code} mark="Received" />
                        <Amount party={row.sent} unit={asset.code} mark="Sent" />
                      </span>
                    </TableCell>
                    <TableCell className="hidden text-right text-xs text-muted-foreground md:table-cell">
                      <time dateTime={row.last}>{when(row.last)}</time>
                    </TableCell>
                    <TableCell className="w-16 text-right">
                      <div className="flex justify-end">
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          aria-label={`Inspect evidence for ${row.address}`}
                          aria-expanded={row.address === counterparty}
                          aria-controls={row.address === counterparty ? "flow-evidence" : undefined}
                          title="Inspect contributing records"
                          onClick={() => onInspect(row.address === counterparty ? null : row.address)}
                        >
                          <ListChecks />
                        </Button>
                        {followable(row.address) && (
                          <Button
                            variant="ghost"
                            size="icon-xs"
                            aria-label={`Trace ${row.address === account ? "back to this account" : shorten(row.address, 4)}`}
                            title={row.address === account ? "Back to this account" : "Trace: show this address's payments"}
                            onClick={() => onFollow(row.address)}
                          >
                            <ArrowRight />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                  {row.address === counterparty && <TableRow>
                    <TableCell colSpan={6} className="whitespace-normal">
                      <ContributingRecords row={row} asset={asset} evidenceWindow={evidenceWindow} account={account} focus={focus} trace={trace} />
                    </TableCell>
                  </TableRow>}
                </Fragment>
              ))}
            </TableBody>
          </Table>
        </CardContent>
        <CardFooter className="flex flex-col items-stretch gap-2 px-3 py-3">
          <p className="text-center text-xs text-muted-foreground">
            {shown.length} of {rows.length} {rows.length === 1 ? "address" : "addresses"} that exchanged {name} with {focus === account ? "this account" : shorten(focus, 4)} in the {evidenceWindow.scope.recordsLoaded.toLocaleString("en-US")} payment record{evidenceWindow.scope.recordsLoaded === 1 ? "" : "s"} loaded. Exact amounts within the loaded window.
          </p>
          {rows.length > LISTED && !all && (
            <Button variant="outline" size="sm" className="self-center" onClick={() => setAll(true)}>
              Show all {rows.length}
            </Button>
          )}
        </CardFooter>
      </Card>
    </section>
  );
}

function ContributingRecords({ row, asset, evidenceWindow, account, focus, trace }: {
  row: FlowCounterpart;
  asset: FlowAsset;
  evidenceWindow: EvidenceWindow;
  account: string;
  focus: string;
  trace: readonly string[];
}) {
  const movements = useMemo(() => counterpartyEvidence(row), [row]);
  const [all, setAll] = useState(false);
  const shown = all ? movements : movements.slice(0, LISTED);
  const download = () => {
    const query = new URLSearchParams({ tab: "flow", flow_asset: asset.asset, flow_counterparty: row.address });
    if (trace.length) query.set("flow_path", trace.join(","));
    const file = {
      version: 1,
      network: `stellar-${EXPLORER_NETWORK.id}`,
      ...evidenceWindow,
      filters: { account, focus, trace, asset: { code: asset.code, issuer: asset.issuer }, counterparty: row.address },
      explorerPath: `/accounts/${account}?${query}`,
      movements,
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2) + "\n"], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `stellar-${EXPLORER_NETWORK.id}-flow-evidence.json`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  };
  return (
    <section id="flow-evidence" aria-label="Contributing records" className="flex min-w-0 flex-col gap-2 py-2">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-medium">Contributing records</h3>
          <p className="text-xs text-muted-foreground">{movements.length} {movements.length === 1 ? "movement" : "movements"} in the loaded payment window</p>
        </div>
        <Button variant="outline" size="sm" onClick={download}>
          <Download data-icon="inline-start" />
          Download evidence
        </Button>
      </header>
      <ul className="divide-y divide-split">
        {shown.map((movement, index) => (
          <li key={index} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-1.5 text-xs">
            <TransactionValue
              className="font-mono tabular-nums"
              createdAt={movement.at ?? undefined}
              getOperationValues={() => [{
                label: movement.direction === "in" ? "Received payment" : "Sent payment",
                amount: movement.amount,
                asset: asset.asset,
              }]}
            >
              {movement.direction === "in" ? "Received" : "Sent"} {movement.amount} {asset.code}
            </TransactionValue>
            {movement.at && <time dateTime={movement.at} className="text-muted-foreground">{movement.at.replace("T", " ")}</time>}
            <span className="flex flex-wrap items-center gap-x-3">
              {movement.operationId && <Link className="inline-flex min-h-6 items-center underline underline-offset-2" href={`/operations/${movement.operationId}`} prefetch={false} aria-label={`Operation ${movement.operationId}`}>Operation</Link>}
              {movement.transactionHash && <Link className="inline-flex min-h-6 items-center underline underline-offset-2" href={`/transactions/${movement.transactionHash}`} prefetch={false} aria-label={`Transaction ${movement.transactionHash}`}>Transaction</Link>}
              {!movement.operationId && !movement.transactionHash && <span className="text-muted-foreground">Record links unavailable</span>}
            </span>
          </li>
        ))}
      </ul>
      {!all && shown.length < movements.length && <Button variant="ghost" size="sm" className="self-start" onClick={() => setAll(true)}>Show all {movements.length} movements</Button>}
    </section>
  );
}
