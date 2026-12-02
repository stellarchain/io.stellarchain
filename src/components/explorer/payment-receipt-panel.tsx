"use client";

import { useCallback } from "react";
import { useExplorerRead } from "@/hooks/use-explorer-query";
import { useDisplayCurrency } from "@/hooks/use-display-currency";
import { useTransactionDex } from "@/hooks/use-transaction-dex";
import { historicalReference, referenceValue } from "@/lib/cex-prices";
import { IS_MAINNET } from "@/lib/orion-origin.mjs";
import { pageShareUrl } from "@/lib/page-sharing";
import { paymentReceiptSections, type PaymentReceipt, type PaymentReceiptMovement } from "@/lib/payment-receipt";
import { utcDateTime } from "@/lib/stellar-model";
import { formatTransactionFiatValue, parseTransactionCandleHistory, transactionCandlePath, transactionDexPath, transactionDexReference } from "@/lib/transaction-value";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Address } from "./address";
import { DetailSummary } from "./detail-summary";
import { CopyButton } from "./entity-controls";
import { EvidenceDownload } from "./evidence-download";
import { NavigationLink as Link } from "./navigation-link";

const MOVEMENT_LABEL: Readonly<Record<PaymentReceiptMovement["kind"], string>> = {
  payment: "Payment", funding: "Account funding", transfer: "Soroban transfer", mint: "Soroban mint",
  "path-source": "Path payment · sent", "path-destination": "Path payment · received",
};

function useReceiptValuation(receipt: PaymentReceipt) {
  const currency = useDisplayCurrency();
  const movement = receipt.movements.find(entry => entry.kind === "path-destination") ??
    (receipt.movements.length === 1 && receipt.movements[0].kind !== "path-source" ? receipt.movements[0] : null);
  const at = Date.parse(receipt.closedAt);
  const cexPath = movement ? transactionCandlePath(receipt.closedAt, currency) : null;
  const dexPath = IS_MAINNET && movement?.asset !== "XLM" && movement ? transactionDexPath(movement.asset, at) : null;
  const cex = useExplorerRead(cexPath, {
    decode: useCallback((raw: unknown) => parseTransactionCandleHistory(raw, receipt.closedAt, currency), [receipt.closedAt, currency]),
    refreshInterval: 0,
  });
  const dex = useTransactionDex(dexPath);
  const quote = cex.data && historicalReference(cex.data.records, receipt.closedAt);
  const issued = dexPath ? transactionDexReference(dex.data, at) : null;
  const xlmRate = movement?.asset === "XLM" ? 1 : issued?.price;
  const estimate = movement && quote && xlmRate ? referenceValue(movement.amount, String(quote.price * xlmRate)) : null;
  const entry = estimate !== null && movement && quote ? {
    amount: movement.amount, asset: movement.asset, currency, estimatedValueUnits: estimate.toString(), valueScale: 18,
    priceBasis: { source: "Orion CEX XLM candle open", path: cexPath!, observedAt: quote.timestamp, period: "15m", price: String(quote.price) },
    dexBasis: issued ? { source: "Orion SDEX average into XLM", path: dexPath!, observedAt: new Date(issued.timestamp).toISOString(), period: "15m", price: String(issued.price) } : null,
  } : null;
  return { currency, estimate, entry, loading: cex.loading || dex.loading };
}

function ReceiptMovement({ movement }: { movement: PaymentReceiptMovement }) {
  const { amount, asset, from, to, kind } = movement;
  const [code, issuer] = asset.split(":");
  return (
    <li className="flex min-w-0 flex-col gap-1.5 px-4 py-3">
      <p className="flex min-w-0 flex-wrap items-baseline justify-between gap-2">
        <span className="font-medium">{MOVEMENT_LABEL[kind]}</span>
        <code className="break-all tabular-nums">{amount} {code}</code>
      </p>
      <dl className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-1 text-xs">
        <dt className="text-tertiary">From</dt><dd className="min-w-0">{from ? <Address id={from} label={false} full /> : "Minted"}</dd>
        <dt className="text-tertiary">To</dt><dd className="min-w-0"><Address id={to} label={false} full /></dd>
        {issuer && <><dt className="text-tertiary">Issuer</dt><dd className="min-w-0"><Address id={issuer} label={false} full /></dd></>}
      </dl>
    </li>
  );
}

export function PaymentReceiptPanel({ receipt }: { receipt: PaymentReceipt }) {
  const { currency, estimate, entry, loading } = useReceiptValuation(receipt);
  const pathname = `/operations/${receipt.operationId}`;
  const transactionPath = `/transactions/${receipt.transactionHash}`;
  const sharePath = `${pathname}?tab=receipt&receipt_for=${receipt.transactionHash}`;
  const shareUrl = typeof window === "undefined" ? undefined : pageShareUrl(new URL(sharePath, window.location.origin))?.href;
  const successful = receipt.status === "committed";
  const rows = successful ? receipt.movements : receipt.attempted;
  const coverage = receipt.movementCoverage === "recorded" ? "Recorded evidence" : receipt.movementCoverage === "partial" ? "Partial evidence" : "Unavailable";
  const movementSource = receipt.movementEvidence === "envelope-and-orion" ? "Checked against the transaction envelope and Orion’s operation record." :
    receipt.movementEvidence === "orion" ? "Reported by Orion’s operation record." : undefined;
  const quoteText = !IS_MAINNET ? "Fiat estimates are unavailable on this network." : !successful ? "Historical estimates apply to committed movements." :
    loading ? "Loading historical reference…" : entry ? formatTransactionFiatValue(estimate, currency) : "No matching historical reference quote.";
  return (
    <div className="explorer-section">
      <DetailSummary title="Payment receipt"
        description="Ledger-bound operation and parent transaction evidence. The fee belongs to the parent transaction."
        rows={[
          { label: "Outcome", value: <Badge variant={successful ? "secondary" : "destructive"}>{successful ? "Committed" : "Failed · movements rolled back"}</Badge> },
          { label: "Transaction", value: <Link className="break-all font-mono text-ios-blue" href={transactionPath}>{receipt.transactionHash}</Link> },
          { label: "Ledger", value: <Link className="text-ios-blue" href={`/ledgers/${receipt.ledger}`}>{receipt.ledger}</Link> },
          { label: "Position", value: <code className="break-all">{receipt.position} · {receipt.operationId}</code> },
          { label: "Closed at", value: <time dateTime={receipt.closedAt} title={receipt.closedAt}>{utcDateTime(receipt.closedAt)}</time> },
          { label: "Transaction fee", value: receipt.fee.chargedStroops !== null ? <code>{receipt.fee.chargedStroops} stroops</code> : "Unavailable" },
          { label: "Fee payer", value: receipt.fee.account ? <div className="flex min-w-0 flex-wrap items-baseline gap-x-2"><Address id={receipt.fee.account} label={false} full /><span className="text-xs text-tertiary">{receipt.fee.evidence === "envelope" ? "Envelope hash checked" : "Reported by Orion"}</span></div> : "Unavailable" },
          { label: "Memo", value: receipt.memo ? receipt.memo.type === "none" ? "None" : <div className="flex min-w-0 flex-wrap gap-x-2"><span>{receipt.memo.type}{"encoding" in receipt.memo ? ` · ${receipt.memo.encoding}` : ""}</span><code className="whitespace-pre-wrap break-all">{receipt.memo.value}</code></div> : "Unavailable" },
        ]}
        footer={<>
          <CopyButton label="Copy receipt link" value={shareUrl} />
          <EvidenceDownload kind="payment" subject={receipt.operationId} sections={paymentReceiptSections(receipt,
            entry ? { name: "Historical reference", state: "recorded", path: entry.priceBasis.path, representation: "json", data: entry } :
              { name: "Historical reference", state: "unavailable", detail: loading ? "The reference read was pending at export." : quoteText },
          )} />
        </>}
      />
      <Card>
        <CardHeader>
          <CardTitle>{successful ? "Recorded movements" : "Reported payment attempts"}</CardTitle>
          <CardDescription>{coverage}. {movementSource} {!successful && "Amounts describe the attempted payment."}</CardDescription>
        </CardHeader>
        <CardContent className="min-w-0">
          {rows.length ? <ul className="divide-y divide-split rounded-xl border border-split">{rows.map((movement, index) => <ReceiptMovement key={index} movement={movement} />)}</ul> : <p className="text-sm text-tertiary">No payment amount can be verified from this operation.</p>}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Transaction-time reference value</CardTitle><CardDescription>Historical market estimate for the recorded destination amount or a single movement.</CardDescription></CardHeader>
        <CardContent className="flex min-w-0 flex-col gap-2 text-sm">
          <p className="font-medium tabular-nums" role="status">{quoteText}</p>
          {entry && <>
            <p className="text-tertiary">{entry.priceBasis.source} · {utcDateTime(entry.priceBasis.observedAt)} · {entry.priceBasis.period}</p>
            {entry.dexBasis && <p className="text-tertiary">{entry.dexBasis.source} · {utcDateTime(entry.dexBasis.observedAt)} · {entry.dexBasis.period}</p>}
          </>}
        </CardContent>
      </Card>
    </div>
  );
}
