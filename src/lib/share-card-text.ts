import { marketIdentity } from "./asset-markets";
import { assetCode } from "./explorer-discovery";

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

const decode = (value: string | undefined) => {
  try {
    return decodeURIComponent(value ?? "");
  } catch {
    return "";
  }
};
const shorten = (value: string, head = 8, tail = 6) => (value.length > head + tail + 1 ? `${value.slice(0, head)}…${value.slice(-tail)}` : value);
const ACCOUNT = /^G[A-Z2-7]{55}$/;

function identity(kind: CardKind, params: Record<string, string | undefined>): Partial<CardText> | null {
  const id = decode(params.id);
  switch (kind) {
    case "account":
      return ACCOUNT.test(id) || /^M[A-Z2-7]{68}$/.test(id) ? { title: shorten(id) } : null;
    case "contract":
      return /^C[A-Z2-7]{55}$/.test(id) ? { title: shorten(id) } : null;
    case "asset": {
      if (id === "XLM" || id === "native") return { title: "XLM", detail: "The native asset of Stellar" };
      const match = /^([A-Za-z0-9]{1,12})[:-](G[A-Z2-7]{55})$/.exec(id);
      return match ? { title: match[1], detail: `Issued by ${shorten(match[2])}` } : null;
    }
    case "transaction":
      return /^[0-9a-f]{64}$/i.test(id) ? { title: shorten(id.toLowerCase(), 10, 8) } : null;
    case "ledger":
      return /^[1-9]\d{0,9}$/.test(id) ? { title: BigInt(id).toLocaleString("en-US") } : null;
    case "operation":
      return /^[1-9]\d{0,19}$/.test(id) ? { title: shorten(id, 9, 7) } : null;
    case "pool":
      return /^[0-9a-f]{64}$/i.test(id) ? { title: shorten(id.toLowerCase(), 10, 8) } : /^L[A-Z2-7]{55}$/.test(id) ? { title: shorten(id) } : null;
    case "claimable":
      return /^[0-9a-f]{72}$/i.test(id) ? { title: shorten(id.toLowerCase(), 10, 8) } : /^B[A-Z2-7]{57}$/.test(id) ? { title: shorten(id) } : null;
    case "market":
      try {
        const market = marketIdentity(decode(params.base), decode(params.counter));
        return { title: `${assetCode(market.base)} / ${assetCode(market.counter)}` };
      } catch {
        return null;
      }
  }
}

export function cardText(kind: CardKind, params: Record<string, string | undefined>): CardText {
  return { ...GENERIC[kind], ...identity(kind, params) };
}
