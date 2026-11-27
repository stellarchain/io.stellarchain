"use client";
import { useEffect, useState } from "react";
import { Zap } from "lucide-react";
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
import { useExplorerRead } from "@/hooks/use-explorer-query";
import {
  decodeInvocation,
  transactionMovements,
  type EvidenceOperation,
  type EvidenceTransaction,
} from "@/lib/transaction-evidence";
import { operationTitle, operationDescription } from "@/lib/entity-breakdown";
import { number, shorten, stroopsToXlm } from "@/lib/stellar-model";
import { formatTransactionFee } from "@/lib/transaction-detail-model";
import { StatusPill } from "@/widgets/stellar/_parts";
import { OpPositionWidget } from "@/widgets/stellar/op-position";
import { OpStateWidget } from "@/widgets/stellar/op-state";
import { RecordsLineageWidget } from "@/widgets/stellar/records-lineage";
import { TxActionWidget } from "@/widgets/stellar/tx-action";
import { TxFeeWidget } from "@/widgets/stellar/tx-fee";
import { TxTimeWidget } from "@/widgets/stellar/tx-time";
import { DetailSkeleton, QueryError } from "./discovery-ui";
import { EntityHero } from "./page-header";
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
// Two facts and a wide strip per row: the strip is two cells on a four-column
// board and four on a six-column one, so neither leaves a hole.
const WIDE_ON_SIX = "@min-[1256px]:col-span-4";

/**
 * A decoded byte array arrives as an index map ({"0":12,"1":255,…}). Hex is the
 * same bytes in the form people read, compare and copy; anything else is shown
 * as returned.
 */
function bytesHex(value: string) {
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const entries = Object.entries(parsed as Record<string, unknown>);
    const bytes = entries.length > 0 && entries.every(([key, byte], index) => key === String(index) && typeof byte === "number" && Number.isInteger(byte) && byte >= 0 && byte <= 255);
    return bytes ? entries.map(([, byte]) => (byte as number).toString(16).padStart(2, "0")).join("") : null;
  } catch {
    return null;
  }
}

function ArgumentValue({ value, index }: { value: string; index: number }) {
  const hex = bytesHex(value);
  if (!hex) return <>{value}</>;
  return (
    <span className="inline-flex max-w-full flex-wrap items-center gap-x-2 gap-y-1">
      <code className="break-all">{hex}</code>
      <span className="font-sans text-muted-foreground">{hex.length / 2} bytes · hex</span>
      <CopyButton value={hex} label={`Copy argument ${index} as hex`} iconOnly />
    </span>
  );
}

export function OperationDetailPage({ id }: { id: string }) {
  const read = useExplorerRead<EvidenceOperation>(`/operations/${id}`),
    op = read.data,
    txRead = useExplorerRead<EvidenceTransaction>(
      op ? `/transactions/${op.transaction_hash}` : null,
    ),
    tx = txRead.data,
    params = useSearchParams(),
    router = useRouter(),
    pathname = usePathname();
  const requested = params.get("tab"),
    tab =
      requested === "effects" || requested === "technical"
        ? requested
        : "overview";
  const setTab = (value: string) => {
    const next = new URLSearchParams(params);
    next.set("tab", value);
    router.replace(`${pathname}?${next}`, { scroll: false });
  };
  const [now, setNow] = useState(0);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setNow(Date.now()));
    return () => cancelAnimationFrame(frame);
  }, []);
  if (!op)
    return read.error ? (
      <div className="explorer-page">
        <QueryError error={read.error} retry={read.retry} />
      </div>
    ) : (
      <DetailSkeleton label="operation" />
    );
  const call = decodeInvocation(op),
    description = operationDescription(op),
    moves = transactionMovements({ successful: op.transaction_successful }, [
      op,
    ]),
    extra = Object.entries(op).filter(
      ([key, value]) =>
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
          "parameters",
          "asset_balance_changes",
          ...(call ? ["function"] : []),
        ].includes(key) &&
        value != null &&
        value !== "" &&
        typeof value !== "object",
    );
  const outcome = op.transaction_successful;
  const target = call ? call.contract : [op.to, op.account, op.into].find((value): value is string => typeof value === "string" && isAddress(value) && value !== op.source_account);
  // Horizon's operation ID ends in the operation's one-based index in its transaction.
  const position = /^\d+$/.test(id) ? Number(BigInt(id) & BigInt(4095)) || null : null;
  const feeText = tx ? formatTransactionFee(tx.fee_charged) : null;
  return (
    <div className="explorer-page">
      <EntityHero
        eyebrow="Stellar operation"
        icon={Zap}
        title={operationTitle(op.type)}
        badges={
          <>
            <StatusPill tone={outcome === true ? "green" : outcome === false ? "red" : "neutral"}>{outcome === true ? "Successful" : outcome === false ? "Failed" : "Result unavailable"}</StatusPill>
            {tx && <StatusPill tone="neutral">Finalized</StatusPill>}
          </>
        }
        description={outcome === false ? "Operation changes were not committed." : "The action, its participants, and the transaction that executed it."}
        identifier={
          <>
            <span>Operation</span>
            <code className="break-all">{id}</code>
            <CopyButton value={id} label="Copy operation ID" iconOnly />
          </>
        }
        actions={
          <>
            <EntityWatchButton reference={{ kind: "operation", id }} compact />
            <CopyButton label="Share operation" iconOnly />
          </>
        }
      />
      <QueryError error={read.error} retry={read.retry} />
      <div className="shelf-grid">
        <div className="bento">
          <OpStateWidget index={0} successful={outcome} ledger={tx?.ledger} />
          <TxTimeWidget index={1} at={String(op.created_at)} now={now} />
          <TxActionWidget
            index={2}
            loading={false}
            successful={outcome !== false}
            sentence={
              <span>
                {description.text}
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
            subtitle="What this operation did"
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
              tx ? { label: "Ledger", value: `#${number(tx.ledger)}`, href: `/ledgers/${tx.ledger}` } : { label: "Ledger", value: "—", note: txRead.error ? "Parent unavailable" : "Loading" },
              { label: "Transaction", value: shorten(op.transaction_hash, 5), title: op.transaction_hash, href: `/transactions/${op.transaction_hash}`, note: tx ? `${number(tx.operation_count)} ${tx.operation_count === 1 ? "operation" : "operations"}` : undefined },
              { label: "Operation", value: shorten(id, 5), title: id },
            ]}
          />
        </div>
      </div>
      <QueryError error={txRead.error} retry={txRead.retry} />
      <Tabs value={tab} onValueChange={setTab}>
        <SectionTabs
          label="Operation sections"
          value={tab}
          onValueChange={setTab}
          items={[
            { value: "overview", label: "Decoded action" },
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
                  value: tx ? <EntityPreviewLink reference={{ kind: "ledger", id: String(tx.ledger) }}>#{number(tx.ledger)}</EntityPreviewLink> : txRead.error ? "Parent transaction unavailable" : "Loading parent transaction…",
                },
                { label: "Timestamp", value: `${new Date(String(op.created_at)).toLocaleString("en-GB", { timeZone: "UTC" })} UTC` },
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
                      {call.arguments.map((value, i) => {
                        let address: string | undefined;
                        try {
                          const parsed = JSON.parse(value);
                          if (
                            typeof parsed === "string" &&
                            isAddress(parsed)
                          )
                            address = parsed;
                        } catch {}
                        return (
                          <TableRow key={i}>
                            <TableCell>{i + 1}</TableCell>
                            <TableCell>
                              <Badge variant="outline">
                                {op.parameters?.[i + 2]?.type ||
                                  "Decoded value"}
                              </Badge>
                            </TableCell>
                            <TableCell className="max-w-lg whitespace-normal break-all font-mono text-xs">
                              {address ? <Address id={address} /> : <ArgumentValue value={value} index={i + 1} />}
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
                            <EntityPreviewLink
                              reference={{ kind: "asset", id: m.asset }}
                            >
                              {shorten(m.asset, 12)}
                            </EntityPreviewLink>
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
            {extra.length > 0 && (
              <DetailSummary
                title="Operation fields"
                description="Original operation-specific values."
                rows={extra.map(([key, value]) => ({
                  label: key.replaceAll("_", " "),
                  value:
                    typeof value === "string" && isAddress(value) ? (
                      <Address id={value} copy />
                    ) : (
                      <code className="break-all text-xs">{String(value)}</code>
                    ),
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
