import { parseClaimableDetail } from "./claimable-detail-read";
import { assetWithIssuer } from "./explorer-discovery";
import { ledgerTotalCoins, parseLedgerPreview } from "./ledger-detail-read";
import { parseOperationPreview } from "./operation-detail-read";
import { parsePoolDetail } from "./pool-detail";
import { createSingleFlight } from "./request-control";
import { orionJson } from "./stellar";
import { issuedAssetLookupPath, parseIssuedAssetLookup, type EntityRef } from "./stellar-model";

export type EntityPreviewRef = EntityRef & {
  kind: "asset" | "claimable" | "ledger" | "operation" | "pool" | "transaction";
};

interface PreviewField {
  label: string;
  value: string;
}

interface EntityPreview {
  title: string;
  fields: [PreviewField, PreviewField, PreviewField];
}

const request = createSingleFlight();
const field = (label: string, value: string | number | null | undefined): PreviewField => ({
  label,
  value: value == null || value === "" ? "—" : String(value),
});

async function fetchPreview(ref: EntityPreviewRef): Promise<EntityPreview> {
  const id = encodeURIComponent(ref.id);
  switch (ref.kind) {
    case "pool": {
      const pool = parsePoolDetail(await orionJson<unknown>(`/liquidity_pools/${id}`), ref.id);
      const fee = pool.fee_bp;
      return {
        // A code alone names no asset: each issued reserve carries its issuer.
        title: pool.reserves.map(reserve => assetWithIssuer(reserve.asset)).join(" / ") + " pool",
        fields: [
          field("Pool ID", pool.id),
          field("Trading fee", Number.isInteger(fee) && fee >= 0 && fee <= 10000 ? `${(fee / 100).toFixed(2)}%` : null),
          field("Share trustlines", typeof pool.total_trustlines === "string" && /^\d+$/.test(pool.total_trustlines) ? pool.total_trustlines : null),
        ],
      };
    }
    case "claimable": {
      const balance = parseClaimableDetail(await orionJson<unknown>(`/claimable_balances/${id}`), ref.id);
      return {
        title: "Claimable balance",
        fields: [
          field("Balance ID", balance.id),
          field("Amount", balance.amount),
          field("Asset", assetWithIssuer(balance.asset)),
        ],
      };
    }
    case "ledger": {
      const ledger = parseLedgerPreview(await orionJson<unknown>(`/ledgers/${id}`), ref.id);
      const closedAt = new Date(ledger.closed_at).toLocaleString("en-GB", {
        dateStyle: "medium",
        timeStyle: "medium",
        timeZone: "UTC",
      });
      return {
        title: `Ledger #${ledger.sequence.toLocaleString("en-US")}`,
        fields: [field("Status", "Finalized"), field("Closed at", closedAt + " UTC"), field("Ledger hash", ledger.hash)],
      };
    }
    case "transaction": {
      const [{ parseTransactionDetail }, raw] = await Promise.all([
        import("./transaction-detail-read"),
        orionJson<unknown>(`/transactions/${id}`),
      ]);
      const tx = parseTransactionDetail(raw, ref.id);
      return {
        title: "Transaction details",
        fields: [
          field("Status", tx.successful ? "Successful" : "Failed"),
          field("Transaction hash", tx.hash),
          field("Ledger", tx.ledger),
        ],
      };
    }
    case "operation": {
      const op = parseOperationPreview(await orionJson<unknown>(`/operations/${id}`), ref.id);
      const status = op.transaction_successful === true
        ? "Successful"
        : op.transaction_successful === false ? "Failed" : "Result unavailable";
      return {
        title: "Operation details",
        fields: [field("Operation ID", op.id), field("Type", op.type.replaceAll("_", " ")), field("Reported status", status)],
      };
    }
    case "asset": {
      if (ref.id.toUpperCase() === "XLM") {
        const page = await orionJson<{ _embedded?: { records?: { sequence: number; total_coins: string }[] } }>("/ledgers?order=desc&limit=1");
        const ledger = page._embedded?.records?.[0];
        const supply = ledger && ledgerTotalCoins(ledger, ledger.sequence) !== null ? ledger.total_coins + " XLM" : null;
        return {
          title: "Stellar Lumens",
          fields: [field("Asset code", "XLM"), field("Type", "Native"), field("Total supply", supply)],
        };
      }
      const path = issuedAssetLookupPath(ref.id);
      if (!path) throw new Error("The issued asset identity is unavailable.");
      const asset = parseIssuedAssetLookup(await orionJson<unknown>(path), ref.id);
      if (!asset) throw new Error("No issued assets were found for this code.");
      return {
        title: `${asset.asset_code} asset`,
        fields: [field("Asset code", asset.asset_code), field("Issuer", asset.asset_issuer), field("Type", asset.asset_type)],
      };
    }
  }
}

export const loadEntityPreview = (ref: EntityPreviewRef) => request(`preview:${ref.kind}:${ref.id}`, () => fetchPreview(ref));
