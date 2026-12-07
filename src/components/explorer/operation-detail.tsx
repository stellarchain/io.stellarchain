"use client";
import { Flash20Filled } from "@fluentui/react-icons";
import { KindTile } from "./entity-name";
import { useCallback, useEffect, useMemo, useState } from "react";
import { SectionTabs } from "./section-tabs";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui/card";
import {
  Table,
  TableHeader,
  TableHead,
  TableBody,
  TableCell,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { useSearchParams, usePathname, useRouter } from "next/navigation";
import { cachedRead, useExplorerQuery } from "@/hooks/use-explorer-query";
import { useOperationParent } from "@/hooks/use-operation-parent";
import { useOperationRisk } from "@/hooks/use-risk-signals";
import {
  decodeInvocation,
  transactionMovements,
  UNAVAILABLE_ASSET_IDENTITY,
} from "@/lib/transaction-evidence";
import { decodeOperationValue } from "@/lib/transaction-xdr";
import { assetIssuerOf, operationTitle, operationDescription } from "@/lib/entity-breakdown";
import { parseOperationDetail } from "@/lib/operation-detail-read";
import { operationMuxedDestinations } from "@/lib/operation-muxed-destinations";
import { paymentReceipt, supportsPaymentReceipt } from "@/lib/payment-receipt";
import { fieldLabel, number, shorten, stroopsToXlm, utcDateTime } from "@/lib/stellar-model";
import { formatTransactionFee, operationParentContext } from "@/lib/transaction-detail-model";
import { StatusPill } from "@/widgets/stellar/_parts";
import { OpPositionWidget } from "@/widgets/stellar/op-position";
import { OpStateWidget } from "@/widgets/stellar/op-state";
import { RecordsLineageWidget } from "@/widgets/stellar/records-lineage";
import { TxActionWidget } from "@/widgets/stellar/tx-action";
import { TxFeeWidget } from "@/widgets/stellar/tx-fee";
import { TxTimeWidget } from "@/widgets/stellar/tx-time";
import { DetailSkeleton, QueryError } from "./discovery-ui";
import { EntityHero, HeroIdentifier } from "./page-header";
import { RiskWarning } from "./risk-warning";
import {
  CopyButton,
  EntityWatchButton,
  EntityPreviewLink,
} from "./entity-controls";
import {
  DetailSummary,
  IdentifierValue,
  JsonRecord,
} from "./detail-summary";
import { EffectRecords } from "./effect-records";
import { ListTools } from "./account-tab-tools";
import { Address, isAddress } from "./address";
import { DecodedOperationValue, OperationFieldValue, operationSourceFields } from "./operation-field-value";
import { PaymentReceiptPanel } from "./payment-receipt-panel";
// Two facts and a wide strip per row: the strip is two cells on a four-column
// board and four on a six-column one, so neither leaves a hole.
const WIDE_ON_SIX = "@min-[1256px]:col-span-4";

export function OperationDetailPage({ id }: { id: string }) {
  const path = `/operations/${encodeURIComponent(id)}`;
  const load = useCallback((fresh: boolean) => cachedRead(path, fresh, raw => parseOperationDetail(raw, id)), [id, path]);
  const read = useExplorerQuery(path, load), op = read.data;
  const txRead = useOperationParent(op?.transaction_hash);
  const params = useSearchParams(),
    router = useRouter(),
    pathname = usePathname();
  const requested = params.get("tab"),
    showReceiptTab = requested === "receipt" || (!!op && supportsPaymentReceipt(op)),
    tab =
      requested === "effects" || requested === "technical" || requested === "receipt"
        ? requested
        : "overview";
  const setTab = (value: string) => {
    const next = new URLSearchParams(params);
    next.set("tab", value);
    if (value !== "receipt") next.delete("receipt_for");
    router.replace(`${pathname}?${next}`, { scroll: false });
  };
  const [now, setNow] = useState(0);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setNow(Date.now()));
    return () => cancelAnimationFrame(frame);
  }, []);
  const receipt = useMemo(() => tab === "receipt" && op ? paymentReceipt(op, txRead.data) : null, [op, tab, txRead.data]);
  const risk = useOperationRisk(op);
  if (!op)
    return read.error ? (
      <div className="explorer-page">
        <QueryError error={read.error} retry={read.retry} />
      </div>
    ) : (
      <DetailSkeleton label="operation" />
    );
  const { parent: tx, position, outcome, conflict } = operationParentContext(op, txRead.data);
  const requestedReceipt = params.get("receipt_for");
  const mismatchedReceipt = requestedReceipt !== null && tx && requestedReceipt !== tx.hash.toLowerCase();
  const call = decodeInvocation(op),
    description = operationDescription(conflict ? { ...op, transaction_successful: undefined } : op,
      conflict ? undefined : outcome ?? tx?.successful),
    muxedDestinations = outcome === true ? operationMuxedDestinations(op) : [],
    moves = transactionMovements({ successful: outcome }, [
      op,
    ]),
    extra = operationSourceFields(op).filter(
      ([key]) =>
        ![
          "_links",
          "id",
          "paging_token",
          "type",
          "type_i",
          "source_account",
          "created_at",
          "transaction_hash",
          "transaction_successful",
          "asset_balance_changes",
          ...(call ? ["function", "parameters"] : []),
        ].includes(key),
    );
  const target = call ? call.contract : [op.to, op.account, op.into].find((value): value is string => typeof value === "string" && isAddress(value) && value !== op.source_account);
  const feeText = tx ? formatTransactionFee(tx.fee_charged) : null;
  const parentError = txRead.error ?? (conflict === "parent" ? "The reported parent transaction does not match this operation's recorded position." : undefined);
  const parentUnavailable = !!parentError;
  return (
    <div className="explorer-page">
      <EntityHero
        kind="Operation"
        media={<KindTile tint="var(--ios-indigo)"><Flash20Filled /></KindTile>}
        title={operationTitle(op.type)}
        badges={
          <>
            <StatusPill tone={outcome === true ? "green" : outcome === false ? "red" : "neutral"}>{outcome === true ? "Successful" : outcome === false ? "Failed" : "Result unavailable"}</StatusPill>
            {tx && <StatusPill tone="neutral">Finalized</StatusPill>}
          </>
        }
        identifier={
          <>
            <code title={id}>
              <HeroIdentifier value={id} chars={8} />
            </code>
            <CopyButton value={id} label="Copy operation ID" subtle iconOnly />
          </>
        }
        // A failed operation says so in words; otherwise the line carries when it ran.
        facts={
          outcome === false ? (
            <span>Operation changes were not committed.</span>
          ) : op.created_at ? (
            <time dateTime={String(op.created_at)} className="tabular-nums">
              {utcDateTime(String(op.created_at))}
            </time>
          ) : undefined
        }
        actions={
          <>
            <EntityWatchButton reference={{ kind: "operation", id }} compact />
            <CopyButton label="Copy page link" iconOnly />
          </>
        }
      />
      <RiskWarning signals={risk.signals} scope="operation" snapshot={risk.snapshot} />
      <QueryError error={read.error} retry={read.retry} />
      {conflict === "outcome" && <p role="status" className="text-sm text-muted-foreground">The operation and its parent transaction report different outcomes.</p>}
      <div className="shelf-grid">
        <div className="bento">
          <OpStateWidget index={0} successful={outcome} ledger={tx?.ledger} />
          <TxTimeWidget index={1} at={String(op.created_at)} now={now} />
          <TxActionWidget
            index={2}
            loading={false}
            successful={outcome}
            sentence={
              <span>
                {description.text}
                {description.asset && (
                  <>
                    {" "}
                    · issuer <Address id={assetIssuerOf(description.asset)} />
                  </>
                )}
                {description.contract && (
                  <>
                    {" "}
                    on <Address id={description.contract} />
                  </>
                )}
              </span>
            }
            from={op.source_account}
            to={target}
            toRole={call ? "Contract" : "Counterparty"}
            subtitle={conflict ? "Reported operation action" : "What this operation did"}
            className={WIDE_ON_SIX}
          />
          <OpPositionWidget index={3} position={position} total={tx ? tx.operation_count : null} loading={txRead.loading && !tx} href={`/transactions/${op.transaction_hash}`} />
          <TxFeeWidget index={4} title="Transaction fee" subtitle="Charged to the parent" charged={tx?.fee_charged ?? ""} max={tx?.max_fee}>
            {feeText ? `${feeText} XLM` : txRead.loading ? "…" : "—"}
          </TxFeeWidget>
          <RecordsLineageWidget
            index={5}
            className={WIDE_ON_SIX}
            steps={[
              tx ? { label: "Ledger", value: `#${number(tx.ledger)}`, href: `/ledgers/${tx.ledger}` } : { label: "Ledger", value: "—", note: parentUnavailable ? "Parent unavailable" : "Loading" },
              { label: "Transaction", value: shorten(op.transaction_hash, 5), title: op.transaction_hash, href: `/transactions/${op.transaction_hash}`, note: tx ? `${number(tx.operation_count)} ${tx.operation_count === 1 ? "operation" : "operations"}` : undefined },
              { label: "Operation", value: shorten(id, 5), title: id },
            ]}
          />
        </div>
      </div>
      <QueryError error={parentError} retry={txRead.retry} />
      <Tabs value={tab} onValueChange={setTab}>
        <SectionTabs
          label="Operation sections"
          value={tab}
          onValueChange={setTab}
          items={[
            { value: "overview", label: "Decoded action" },
            ...(showReceiptTab ? [{ value: "receipt", label: "Payment receipt" }] : []),
            { value: "effects", label: "Effects" },
            { value: "technical", label: "Raw JSON", advanced: true },
          ]}
        >
          <ListTools
            key={tab}
            tab={tab === "effects" ? "effects" : "default"}
            saveTitle={`Operation ${id} ${tab}`}
          />
        </SectionTabs>
        {showReceiptTab && <TabsContent value="receipt">
          {receipt && !mismatchedReceipt ? <PaymentReceiptPanel receipt={receipt} /> : (
            <Card><CardContent>
              <p role="status" className="text-sm text-secondary">
                {mismatchedReceipt ? "This operation belongs to a different transaction than the linked receipt." :
                  txRead.loading ? "Checking the parent transaction…" : "A matching parent, ledger position, time and outcome are required to verify this payment."}
              </p>
            </CardContent></Card>
          )}
        </TabsContent>}
        <TabsContent value="overview">
          <div className="flex flex-col gap-(--explorer-page-gap)">
            <DetailSummary
              title="Operation record"
              description="Exact identifiers of the operation and the transaction that executed it."
              rows={[
                { label: "Operation ID", value: <IdentifierValue value={id} /> },
                { label: "Type", value: <code className="text-xs">{op.type}</code> },
                {
                  label: "Transaction",
                  value: (
                    <div className="flex flex-wrap items-center gap-2">
                      <EntityPreviewLink reference={{ kind: "transaction", id: op.transaction_hash }}>
                        <span className="min-w-0 truncate">{shorten(op.transaction_hash, 12)}</span>
                      </EntityPreviewLink>
                      {tx && (
                        <span className="text-xs text-muted-foreground">
                          {number(tx.operation_count)} operation
                          {tx.operation_count === 1 ? "" : "s"} in transaction
                        </span>
                      )}
                    </div>
                  ),
                },
                {
                  label: "Ledger",
                  value: tx ? <EntityPreviewLink reference={{ kind: "ledger", id: String(tx.ledger) }}>#{number(tx.ledger)}</EntityPreviewLink> : parentUnavailable ? "Parent transaction unavailable" : "Loading parent transaction…",
                },
                { label: "Timestamp", value: utcDateTime(String(op.created_at)) },
                { label: "Source account", value: <Address id={op.source_account} copy /> },
                {
                  label: "Transaction fee",
                  value: tx ? (
                    <span className="font-mono">
                      {stroopsToXlm(tx.fee_charged)} XLM{" "}
                      <span className="text-muted-foreground">
                        · paid by <Address id={tx.fee_account ?? tx.source_account} />
                      </span>
                    </span>
                  ) : (
                    "Unavailable until the parent transaction is loaded"
                  ),
                },
              ]}
            />
            {call && (
              <Card>
                <CardHeader>
                  <CardTitle>Contract invocation</CardTitle>
                  <CardDescription>
                    Function and arguments decoded using the official Stellar
                    SDK. Argument values do not by themselves prove a transfer.
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-(--explorer-page-gap)">
                  <div className="flex flex-wrap items-center gap-3">
                    <Badge variant="secondary">{call.functionName}()</Badge>
                    <Address id={call.contract} />
                  </div>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Argument</TableHead>
                        <TableHead>Type</TableHead>
                        <TableHead>Decoded value</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {call.arguments.map((parameter, i) => {
                        const value = decodeOperationValue(parameter.value);
                        return (
                          <TableRow key={i}>
                            <TableCell>{i + 1}</TableCell>
                            <TableCell>
                              <Badge variant="outline">{parameter.type || value.type}</Badge>
                            </TableCell>
                            <TableCell className="max-w-lg whitespace-normal break-all font-mono text-xs">
                              <DecodedOperationValue value={value} argumentIndex={i + 1} />
                            </TableCell>
                          </TableRow>
                        );
                      })}
                      {!call.arguments.length && (
                        <TableRow>
                          <TableCell colSpan={3} className="text-muted-foreground">No arguments.</TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            )}
            {moves.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle>Evidenced asset movements</CardTitle>
                  <CardDescription>
                    Exact movements recorded by this successful operation.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>From</TableHead>
                        <TableHead>To</TableHead>
                        <TableHead className="text-right tabular-nums">Exact amount</TableHead>
                        <TableHead>Asset · issuer</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {moves.map((m, i) => (
                        <TableRow key={i}>
                          <TableCell>
                            <Address id={m.from} />
                          </TableCell>
                          <TableCell>
                            <Address id={m.to} />
                          </TableCell>
                          <TableCell className="text-right font-mono tabular-nums">
                            {m.amount}
                          </TableCell>
                          <TableCell>
                            {m.asset === UNAVAILABLE_ASSET_IDENTITY ? <span className="text-muted-foreground">{m.asset}</span> : (
                              <EntityPreviewLink reference={{ kind: "asset", id: m.asset }}>
                                {shorten(m.asset, 12)}
                              </EntityPreviewLink>
                            )}
                            {m.sendAmount && (
                              <p className="text-xs text-muted-foreground">
                                Sent {m.sendAmount} {m.sendAsset?.split(":")[0]}
                              </p>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            )}
            {muxedDestinations.length > 0 && (
              <DetailSummary
                title="Muxed contract destinations"
                description="Destination IDs reported for transfers and mints in this operation."
                rows={muxedDestinations.map(({ address, base, index, muxedId, type }) => ({
                  label: `${type === "transfer" ? "Transfer" : "Mint"} · change ${index}`,
                  value: (
                    <div className="flex min-w-0 flex-col items-start gap-1">
                      <Address id={address} full copy label={false} />
                      <span className="flex min-w-0 flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                        Base contract <Address id={base} />
                      </span>
                      <span className="text-xs text-muted-foreground">Muxed ID <code className="tabular-nums text-foreground">{muxedId}</code></span>
                    </div>
                  ),
                }))}
              />
            )}
            {extra.length > 0 && (
              <DetailSummary
                title="Operation fields"
                description="Original operation-specific values."
                rows={extra.map(([key, value]) => ({
                  label: fieldLabel(key),
                  value: <OperationFieldValue operationType={op.type} field={key} value={value} copyAddress />,
                }))}
              />
            )}
          </div>
        </TabsContent>
        <TabsContent value="effects">
          <EffectRecords path={`/operations/${id}/effects`} />
        </TabsContent>
        <TabsContent value="technical">
          <JsonRecord value={op} title="Operation source record" />
        </TabsContent>
      </Tabs>
    </div>
  );
}
