import { marketFromDecodedParams, marketLabel } from "./market-identity";
import { recordRouteIdentity } from "./record-route-identity";
import { decodeEntityId, parseIssuedAssetId } from "./stellar-model";

/**
 * What a share card says about a record, from its route parameters alone.
 * Route parameters are untrusted: a value is drawn only once it has the exact
 * shape of the identifier it claims to be. Anything else gets the family's
 * generic card, so a crafted link cannot put its own words on a card.
 */
export type CardKind = "account" | "asset" | "contract" | "transaction" | "ledger" | "operation" | "market" | "pool" | "claimable";

export interface CardText {
  eyebrow: string;
  title: string;
  detail: string;
}

const GENERIC: Record<CardKind, CardText> = {
  account: { eyebrow: "Account", title: "Stellar account", detail: "Balances, activity and counterparties" },
  asset: { eyebrow: "Asset", title: "Stellar asset", detail: "Supply, holders, markets and transfers" },
  contract: { eyebrow: "Soroban contract", title: "Soroban contract", detail: "Interface, storage, events and activity" },
  transaction: { eyebrow: "Transaction", title: "Stellar transaction", detail: "Operations, fees and effects" },
  ledger: { eyebrow: "Ledger", title: "Stellar ledger", detail: "Transactions, operations and fees" },
  operation: { eyebrow: "Operation", title: "Stellar operation", detail: "Decoded action, participants and effects" },
  market: { eyebrow: "Market", title: "Stellar market", detail: "Price, order book and on-chain trades" },
  pool: { eyebrow: "Liquidity pool", title: "Liquidity pool", detail: "Reserves, shares and trades" },
  claimable: { eyebrow: "Claimable balance", title: "Claimable balance", detail: "Amount, claimants and conditions" },
};

const shorten = (value: string, head = 8, tail = 6) => (value.length > head + tail + 1 ? `${value.slice(0, head)}…${value.slice(-tail)}` : value);

function identity(kind: CardKind, params: Record<string, string | undefined>): Partial<CardText> | null {
  if (kind === "market") {
    try {
      const market = marketFromDecodedParams(params);
      return market ? { title: marketLabel(market.identity) } : null;
    } catch {
      return null;
    }
  }
  if (kind === "asset") {
    const id = decodeEntityId(params.id ?? "") ?? "";
    if (/^(?:xlm|native)$/i.test(id)) return { title: "XLM", detail: "The native asset of Stellar" };
    // The card has also served the legacy dashed form of an issued asset.
    const asset = parseIssuedAssetId(id.replace("-", ":"));
    return asset ? { title: asset.code, detail: `Issued by ${shorten(asset.issuer)}` } : null;
  }
  const record = recordRouteIdentity(kind, params.id ?? "");
  if (!record) return null;
  const { id, ledger } = record;
  switch (kind) {
    case "account":
    case "contract":
      return { title: shorten(id) };
    case "transaction":
      return { title: shorten(id.toLowerCase(), 10, 8) };
    case "ledger":
      return ledger === undefined ? null : { title: ledger.toLocaleString("en-US") };
    case "operation":
      return { title: shorten(id, 9, 7) };
    case "pool":
      return { title: id.startsWith("L") ? shorten(id) : shorten(id.toLowerCase(), 10, 8) };
    case "claimable":
      return { title: id.startsWith("B") ? shorten(id) : shorten(id.toLowerCase(), 10, 8) };
  }
}

export function cardText(kind: CardKind, params: Record<string, string | undefined>): CardText {
  return { ...GENERIC[kind], ...identity(kind, params) };
}
